import {
  ActivityType,
  ChangeProposalEntityType,
  ChangeProposalStatus,
  Currency,
  Prisma,
  Priority,
  Role,
  OpportunityStage,
} from '@prisma/client'
import type { FastifyPluginAsync } from 'fastify'
import { z } from 'zod'
import {
  buildDiffPayload,
  createChangeProposalNotification,
  resolveChangeProposalNotifications,
  toJsonValue,
} from '../change-proposals/shared.js'
import {
  activeOpportunityStages,
  ensureCompanyExists,
  ensureContactMatchesCompany,
  ensureActiveBranch,
  ensureActiveUser,
  hasGlobalReadAccess,
  isActivePipelineStage,
  mutationRoles,
  normalizeOptionalText,
  normalizeRequiredText,
  opportunityStageInputError,
  syncActivitySnapshots,
  toDecimal,
  toWeightedAmount,
  writeAuditLog,
} from '../crm/shared.js'

const opportunityQuerySchema = z.object({
  q: z.string().trim().optional(),
  companyId: z.string().trim().optional(),
  contactId: z.string().trim().optional(),
  stage: z.nativeEnum(OpportunityStage).optional(),
  priority: z.nativeEnum(Priority).optional(),
  outcome: z.enum(['active', 'lost', 'all']).optional(),
})

const lostOpportunityBodySchema = z.object({
  reason: z.string().trim().min(2, 'Seleccioná un motivo de pérdida'),
  notes: z.string().optional().nullable(),
})

const changeProposalReviewSchema = z.object({
  decision: z.enum(['APPROVE', 'REJECT']),
  response: z.string().optional().nullable(),
})

const changeProposalParamsSchema = z.object({
  id: z.string().min(1),
  proposalId: z.string().min(1),
})

const opportunityBodySchema = z.object({
  companyId: z.string().min(1),
  contactId: z.string().optional().nullable(),
  contactIds: z.array(z.string().min(1)).optional(),
  contactLinks: z
    .array(
      z.object({
        contactId: z.string().min(1),
        roleId: z.string().optional().nullable(),
        isPrimary: z.boolean().optional(),
      })
    )
    .optional(),
  ownerUserId: z.string().optional().nullable(),
  collaboratorUserIds: z.array(z.string().min(1)).optional(),
  branchId: z.string().optional().nullable(),
  title: z.string().min(2),
  stage: z.nativeEnum(OpportunityStage),
  priority: z.nativeEnum(Priority).optional(),
  probability: z.coerce.number().int().min(0).max(100),
  potentialValue: z.coerce.number().positive(),
  currency: z.nativeEnum(Currency).optional(),
  nextAction: z.string().optional().nullable(),
  nextActionDate: z.coerce.date().optional().nullable(),
  notes: z.string().optional().nullable(),
  score: z.coerce.number().int().min(0).max(100).optional().nullable(),
})
const opportunityPatchSchema = opportunityBodySchema.partial()

function buildOpportunityData(input: z.infer<typeof opportunityBodySchema>) {
  return {
    companyId: input.companyId,
    contactId: input.contactId ?? null,
    ownerUserId: input.ownerUserId ?? null,
    title: normalizeRequiredText(input.title),
    stage: input.stage,
    priority: input.priority ?? Priority.MEDIA,
    probability: input.probability,
    potentialValue: toDecimal(input.potentialValue)!,
    weightedAmount: toWeightedAmount(input.potentialValue, input.probability)!,
    currency: input.currency ?? Currency.USD,
    nextAction: normalizeOptionalText(input.nextAction),
    nextActionDate: input.nextActionDate ?? null,
    notes: normalizeOptionalText(input.notes),
    score: input.score ?? 0,
  }
}

function opportunityAccessWhere(authUser: { sub: string; role: Role; branchId?: string | null }): Prisma.OpportunityWhereInput {
  if (hasGlobalReadAccess(authUser.role)) {
    return {}
  }

  if (authUser.role === Role.BRANCH_MANAGER && authUser.branchId) {
    return { branchId: authUser.branchId }
  }

  return {
    OR: [
      { ownerUserId: authUser.sub },
      { collaborators: { some: { userId: authUser.sub } } },
    ],
  }
}

function canViewOpportunity(
  authUser: { sub: string; role: Role; branchId?: string | null },
  opportunity: { ownerUserId: string | null; branchId?: string | null; collaborators?: Array<{ userId: string }> }
) {
  return (
    hasGlobalReadAccess(authUser.role) ||
    (authUser.role === Role.BRANCH_MANAGER &&
      Boolean(authUser.branchId && opportunity.branchId === authUser.branchId)) ||
    opportunity.ownerUserId === authUser.sub ||
    Boolean(opportunity.collaborators?.some((collaborator) => collaborator.userId === authUser.sub))
  )
}

function canManageOpportunity(
  authUser: { sub: string; role: Role },
  opportunity: { ownerUserId: string | null }
) {
  return authUser.role === Role.ADMIN || opportunity.ownerUserId === authUser.sub
}

function normalizeCollaboratorUserIds(userIds: string[] | undefined, ownerUserId: string | null) {
  return Array.from(new Set(userIds ?? [])).filter((userId) => userId !== ownerUserId)
}

function fixedOwnerChangeError(entityLabel: string) {
  return `El responsable principal de ${entityLabel} queda fijo. Solo puede modificar colaboradores, no transferir la titularidad.`
}

function hasActivitySnapshotFields(input: Pick<OpportunityPatchInput, 'nextAction' | 'nextActionDate'>) {
  return input.nextAction !== undefined || input.nextActionDate !== undefined
}

function activitySnapshotEditError() {
  return 'La última actividad y la próxima acción de una oportunidad se actualizan cargando una actividad, no editando la oportunidad.'
}

function buildInitialOpportunityActivityData(input: {
  companyId: string
  contactId: string
  opportunityId: string
  title: string
  notes?: string | null
  nextAction?: string | null
  nextActionDate?: Date | null
}) {
  return {
    companyId: input.companyId,
    contactId: input.contactId,
    opportunityId: input.opportunityId,
    type: ActivityType.OTRO,
    medium: null,
    reason: 'Alta de oportunidad',
    subject: `Alta de oportunidad: ${normalizeRequiredText(input.title)}`,
    notes: normalizeOptionalText(input.notes),
    happenedAt: new Date(),
    nextAction: normalizeOptionalText(input.nextAction),
    nextActionDate: input.nextActionDate ?? null,
  } satisfies Prisma.ActivityUncheckedCreateInput
}

function opportunityInclude() {
  return {
    company: {
      select: {
        id: true,
        name: true,
      },
    },
    contact: {
      select: {
        id: true,
        fullName: true,
      },
    },
    ownerUser: {
      select: { id: true, fullName: true, email: true },
    },
    branch: {
      select: { id: true, key: true, name: true },
    },
    lostByUser: {
      select: { id: true, fullName: true, email: true },
    },
    contacts: {
      orderBy: [{ isPrimary: 'desc' }, { createdAt: 'asc' }],
      include: {
        contact: {
          select: { id: true, fullName: true, title: true, email: true, phone: true },
        },
        role: {
          select: { id: true, key: true, label: true },
        },
      },
    },
    collaborators: {
      include: {
        user: { select: { id: true, fullName: true, email: true } },
        department: { select: { id: true, name: true, key: true } },
      },
    },
    project: {
      select: { id: true, title: true, status: true },
    },
    _count: {
      select: {
        activities: true,
      },
    },
  } satisfies Prisma.OpportunityInclude
}

function resolveOpportunityContactIds(input: {
  contactId?: string | null
  contactIds?: string[]
  contactLinks?: Array<{ contactId: string; roleId?: string | null; isPrimary?: boolean }>
}) {
  return resolveOpportunityContactLinks(input).map((link) => link.contactId)
}

function resolveOpportunityContactLinks(input: {
  contactId?: string | null
  contactIds?: string[]
  contactLinks?: Array<{ contactId: string; roleId?: string | null; isPrimary?: boolean }>
}) {
  const linksByContactId = new Map<
    string,
    { contactId: string; roleId: string | null; isPrimary: boolean }
  >()

  for (const contactId of input.contactIds ?? []) {
    linksByContactId.set(contactId, {
      contactId,
      roleId: null,
      isPrimary: false,
    })
  }

  for (const link of input.contactLinks ?? []) {
    linksByContactId.set(link.contactId, {
      contactId: link.contactId,
      roleId: link.roleId ?? null,
      isPrimary: link.isPrimary ?? false,
    })
  }

  if (input.contactId) {
    const existingLink = linksByContactId.get(input.contactId)
    linksByContactId.set(input.contactId, {
      contactId: input.contactId,
      roleId: existingLink?.roleId ?? null,
      isPrimary: true,
    })
  }

  const links = Array.from(linksByContactId.values())

  if (links.length > 0 && !links.some((link) => link.isPrimary)) {
    links[0] = { ...links[0], isPrimary: true }
  }

  return links
}

async function ensureActiveContactRole(
  fastify: Parameters<FastifyPluginAsync>[0],
  roleId: string
) {
  return fastify.prisma.contactRole.findFirst({
    where: {
      id: roleId,
      isActive: true,
    },
    select: { id: true },
  })
}

async function validateOpportunityParticipants(
  fastify: Parameters<FastifyPluginAsync>[0],
  input: z.infer<typeof opportunityBodySchema>
) {
  const contactLinks = resolveOpportunityContactLinks(input)
  const contactIds = contactLinks.map((link) => link.contactId)

  if (contactIds.length === 0) {
    return { ok: false as const, message: 'La oportunidad necesita al menos un contacto' }
  }

  for (const contactId of contactIds) {
    const contact = await ensureContactMatchesCompany(fastify, contactId, input.companyId)

    if (!contact) {
      return {
        ok: false as const,
        message: 'Uno o más contactos no pertenecen a la empresa seleccionada',
      }
    }
  }

  const roleIds = Array.from(
    new Set(contactLinks.map((link) => link.roleId).filter((roleId): roleId is string => Boolean(roleId)))
  )

  for (const roleId of roleIds) {
    const role = await ensureActiveContactRole(fastify, roleId)

    if (!role) {
      return { ok: false as const, message: 'Uno o más roles de contacto no son válidos' }
    }
  }

  if (input.ownerUserId) {
    const owner = await ensureActiveUser(fastify, input.ownerUserId)

    if (!owner) {
      return { ok: false as const, message: 'Responsable inválido' }
    }
  }

  const collaboratorUserIds = Array.from(new Set(input.collaboratorUserIds ?? []))

  for (const userId of collaboratorUserIds) {
    const user = await ensureActiveUser(fastify, userId)

    if (!user) {
      return { ok: false as const, message: 'Uno o más colaboradores no son válidos' }
    }
  }

  return { ok: true as const, contactIds, contactLinks, collaboratorUserIds }
}

async function resolveOpportunityBranchId(
  fastify: Parameters<FastifyPluginAsync>[0],
  input: {
    requestedBranchId?: string | null
    ownerUserId: string | null | undefined
    fallbackBranchId?: string | null
  }
) {
  if (input.requestedBranchId !== undefined) {
    if (!input.requestedBranchId) {
      return { ok: true as const, branchId: null }
    }

    const branch = await ensureActiveBranch(fastify, input.requestedBranchId)

    if (!branch) {
      return { ok: false as const, message: 'Sucursal inválida' }
    }

    return { ok: true as const, branchId: branch.id }
  }

  if (input.ownerUserId) {
    const owner = await fastify.prisma.user.findUnique({
      where: { id: input.ownerUserId },
      select: { branchId: true },
    })

    if (owner?.branchId) {
      return { ok: true as const, branchId: owner.branchId }
    }
  }

  return { ok: true as const, branchId: input.fallbackBranchId ?? null }
}

type OpportunityPatchInput = z.infer<typeof opportunityPatchSchema>
type OpportunityWithLinks = Prisma.OpportunityGetPayload<{
  include: { contacts: true; collaborators: true }
}>

function toIsoDate(value?: Date | string | null) {
  if (!value) {
    return null
  }

  return value instanceof Date ? value.toISOString() : new Date(value).toISOString()
}

function toNumberValue(value: number | string | Prisma.Decimal | null | undefined) {
  if (value === null || value === undefined) {
    return null
  }

  return Number(value)
}

function opportunitySnapshot(opportunity: OpportunityWithLinks) {
  const contactLinks = opportunity.contacts.length
    ? opportunity.contacts.map((link) => ({
        contactId: link.contactId,
        roleId: link.roleId,
        isPrimary: link.isPrimary,
      }))
    : opportunity.contactId
      ? [{ contactId: opportunity.contactId, roleId: null, isPrimary: true }]
      : []
  const primaryContactId =
    contactLinks.find((link) => link.isPrimary)?.contactId ??
    opportunity.contactId ??
    contactLinks[0]?.contactId ??
    null

  return {
    companyId: opportunity.companyId,
    contactId: primaryContactId,
    contactIds: contactLinks.map((link) => link.contactId),
    contactLinks,
    ownerUserId: opportunity.ownerUserId,
    branchId: opportunity.branchId,
    collaboratorUserIds: opportunity.collaborators.map((collaborator) => collaborator.userId).sort(),
    title: opportunity.title,
    stage: opportunity.stage,
    priority: opportunity.priority,
    probability: opportunity.probability,
    potentialValue: toNumberValue(opportunity.potentialValue),
    currency: opportunity.currency,
    nextAction: opportunity.nextAction,
    nextActionDate: toIsoDate(opportunity.nextActionDate),
    notes: opportunity.notes,
    score: opportunity.score,
  }
}

async function buildOpportunityPatchPlan(
  fastify: Parameters<FastifyPluginAsync>[0],
  existingOpportunity: OpportunityWithLinks,
  input: OpportunityPatchInput
) {
  const stageError = opportunityStageInputError(input.stage)

  if (stageError) {
    return { ok: false as const, statusCode: 400, message: stageError }
  }

  const nextCompanyId = input.companyId ?? existingOpportunity.companyId

  if (input.companyId) {
    const company = await ensureCompanyExists(fastify, input.companyId)

    if (!company) {
      return { ok: false as const, statusCode: 404, message: 'Empresa no encontrada' }
    }
  }

  const shouldUpdateContacts =
    input.contactId !== undefined ||
    input.contactIds !== undefined ||
    input.contactLinks !== undefined
  const existingContactLinks = opportunitySnapshot(existingOpportunity).contactLinks
  const nextContactId =
    input.contactId !== undefined ? input.contactId : existingOpportunity.contactId
  const nextContactLinks = shouldUpdateContacts
    ? resolveOpportunityContactLinks({
        contactId: nextContactId,
        contactIds: input.contactIds,
        contactLinks: input.contactLinks,
      })
    : existingContactLinks
  const nextContactIds = nextContactLinks.map((link) => link.contactId)
  const nextPrimaryContactId =
    nextContactLinks.find((link) => link.isPrimary)?.contactId ?? nextContactIds[0]

  if (nextContactIds.length === 0) {
    return { ok: false as const, statusCode: 400, message: 'La oportunidad necesita al menos un contacto' }
  }

  for (const contactId of nextContactIds) {
    const contact = await ensureContactMatchesCompany(fastify, contactId, nextCompanyId)

    if (!contact) {
      return {
        ok: false as const,
        statusCode: 400,
        message: 'Uno o más contactos no pertenecen a la empresa seleccionada',
      }
    }
  }

  const roleIds = Array.from(
    new Set(
      nextContactLinks
        .map((link) => link.roleId)
        .filter((roleId): roleId is string => Boolean(roleId))
    )
  )

  for (const roleId of roleIds) {
    const role = await ensureActiveContactRole(fastify, roleId)

    if (!role) {
      return { ok: false as const, statusCode: 400, message: 'Uno o más roles de contacto no son válidos' }
    }
  }

  const nextOwnerUserId =
    input.ownerUserId !== undefined ? input.ownerUserId ?? null : existingOpportunity.ownerUserId
  const branchResolution = await resolveOpportunityBranchId(fastify, {
    requestedBranchId: input.branchId,
    ownerUserId: nextOwnerUserId,
    fallbackBranchId: existingOpportunity.branchId,
  })

  if (!branchResolution.ok) {
    return { ok: false as const, statusCode: 400, message: branchResolution.message }
  }

  const collaboratorUserIds =
    input.collaboratorUserIds !== undefined
      ? normalizeCollaboratorUserIds(input.collaboratorUserIds, nextOwnerUserId)
      : null

  if (collaboratorUserIds) {
    for (const userId of collaboratorUserIds) {
      const user = await ensureActiveUser(fastify, userId)

      if (!user) {
        return { ok: false as const, statusCode: 400, message: 'Uno o más colaboradores no son válidos' }
      }
    }
  }

  const nextPotentialValue =
    input.potentialValue !== undefined
      ? input.potentialValue
      : existingOpportunity.potentialValue.toNumber()
  const nextProbability =
    input.probability !== undefined ? input.probability : existingOpportunity.probability

  const data: Prisma.OpportunityUncheckedUpdateInput = {
    ...(input.companyId ? { companyId: input.companyId } : {}),
    ...(shouldUpdateContacts ? { contactId: nextPrimaryContactId } : {}),
    ...(input.ownerUserId !== undefined ? { ownerUserId: nextOwnerUserId } : {}),
    ...(input.branchId !== undefined ? { branchId: branchResolution.branchId } : {}),
    ...(input.title ? { title: normalizeRequiredText(input.title) } : {}),
    ...(input.stage ? { stage: input.stage } : {}),
    ...(input.priority ? { priority: input.priority } : {}),
    ...(input.probability !== undefined ? { probability: input.probability } : {}),
    ...(input.potentialValue !== undefined ? { potentialValue: toDecimal(input.potentialValue)! } : {}),
    ...(input.currency ? { currency: input.currency } : {}),
    weightedAmount: toWeightedAmount(nextPotentialValue, nextProbability)!,
    ...(input.notes !== undefined ? { notes: normalizeOptionalText(input.notes) } : {}),
    ...(input.score !== undefined ? { score: input.score ?? 0 } : {}),
  }

  return {
    ok: true as const,
    data,
    branchId: branchResolution.branchId,
    shouldUpdateContacts,
    nextContactLinks,
    nextPrimaryContactId,
    collaboratorUserIds,
  }
}

async function applyOpportunityPatchPlan(
  fastify: Parameters<FastifyPluginAsync>[0],
  opportunityId: string,
  plan: Extract<Awaited<ReturnType<typeof buildOpportunityPatchPlan>>, { ok: true }>
) {
  return fastify.prisma.$transaction(async (tx) => {
    const updatedOpportunity = await tx.opportunity.update({
      where: { id: opportunityId },
      data: plan.data,
    })

    if (plan.shouldUpdateContacts) {
      await tx.opportunityContact.deleteMany({
        where: { opportunityId: updatedOpportunity.id },
      })
      await tx.opportunityContact.createMany({
        data: plan.nextContactLinks.map((link) => ({
          opportunityId: updatedOpportunity.id,
          contactId: link.contactId,
          roleId: link.roleId,
          isPrimary: link.contactId === plan.nextPrimaryContactId,
        })),
        skipDuplicates: true,
      })
    }

    if (plan.collaboratorUserIds) {
      await tx.opportunityCollaborator.deleteMany({
        where: { opportunityId: updatedOpportunity.id },
      })
      await tx.opportunityCollaborator.createMany({
        data: plan.collaboratorUserIds.map((userId) => ({
          opportunityId: updatedOpportunity.id,
          userId,
        })),
        skipDuplicates: true,
      })
    }

    return tx.opportunity.findUniqueOrThrow({
      where: { id: updatedOpportunity.id },
      include: opportunityInclude(),
    })
  })
}

function mergeOpportunitySnapshot(
  beforePayload: ReturnType<typeof opportunitySnapshot>,
  input: OpportunityPatchInput,
  plan: Extract<Awaited<ReturnType<typeof buildOpportunityPatchPlan>>, { ok: true }>
) {
  const contactLinks = plan.nextContactLinks.map((link) => ({
    contactId: link.contactId,
    roleId: link.roleId,
    isPrimary: link.contactId === plan.nextPrimaryContactId,
  }))

  return {
    ...beforePayload,
    ...(input.companyId !== undefined ? { companyId: input.companyId } : {}),
    ...(plan.shouldUpdateContacts
      ? {
          contactId: plan.nextPrimaryContactId,
          contactIds: contactLinks.map((link) => link.contactId),
          contactLinks,
        }
      : {}),
    ...(input.title !== undefined ? { title: normalizeRequiredText(input.title) } : {}),
    ...(input.branchId !== undefined ? { branchId: plan.branchId } : {}),
    ...(input.stage !== undefined ? { stage: input.stage } : {}),
    ...(input.priority !== undefined ? { priority: input.priority ?? Priority.MEDIA } : {}),
    ...(input.probability !== undefined ? { probability: input.probability } : {}),
    ...(input.potentialValue !== undefined ? { potentialValue: toNumberValue(input.potentialValue) } : {}),
    ...(input.currency !== undefined ? { currency: input.currency } : {}),
    ...(input.notes !== undefined ? { notes: normalizeOptionalText(input.notes) } : {}),
    ...(input.score !== undefined ? { score: input.score ?? 0 } : {}),
    ...(plan.collaboratorUserIds
      ? { collaboratorUserIds: [...plan.collaboratorUserIds].sort() }
      : {}),
  }
}

export const opportunityRoutes: FastifyPluginAsync = async (fastify) => {
  fastify.get(
    '/opportunities',
    {
      preHandler: fastify.authorize([Role.ADMIN, Role.USER, Role.BRANCH_MANAGER, Role.READ_ONLY]),
    },
    async (request, reply) => {
      const parsed = opportunityQuerySchema.safeParse(request.query)

      if (!parsed.success) {
        return reply.code(400).send({
          message: 'Query inválida',
          issues: parsed.error.flatten(),
        })
      }

      const { q, companyId, contactId, stage, priority, outcome = 'active' } = parsed.data
      const filters: Prisma.OpportunityWhereInput[] = [opportunityAccessWhere(request.authUser)]

      if (outcome === 'active') {
        filters.push({
          lostAt: null,
          project: null,
          stage: { in: [...activeOpportunityStages] },
        })
      } else if (outcome === 'lost') {
        filters.push({ lostAt: { not: null } })
      }

      if (companyId) {
        filters.push({ companyId })
      }

      if (contactId) {
        filters.push({
          OR: [{ contactId }, { contacts: { some: { contactId } } }],
        })
      }

      if (stage) {
        const stageError = opportunityStageInputError(stage)

        if (stageError) {
          return reply.code(400).send({ message: stageError })
        }

        filters.push({ stage })
      }

      if (priority) {
        filters.push({ priority })
      }

      if (q) {
        filters.push({
          OR: [
            { title: { contains: q, mode: 'insensitive' } },
            { nextAction: { contains: q, mode: 'insensitive' } },
            { notes: { contains: q, mode: 'insensitive' } },
            { company: { name: { contains: q, mode: 'insensitive' } } },
            { contact: { fullName: { contains: q, mode: 'insensitive' } } },
            { contacts: { some: { contact: { fullName: { contains: q, mode: 'insensitive' } } } } },
            { ownerUser: { fullName: { contains: q, mode: 'insensitive' } } },
          ],
        })
      }

      const opportunities = await fastify.prisma.opportunity.findMany({
        where: {
          AND: filters,
        },
        orderBy: [{ updatedAt: 'desc' }, { title: 'asc' }],
        include: opportunityInclude(),
      })

      return { opportunities }
    }
  )

  fastify.get(
    '/opportunities/:id',
    {
      preHandler: fastify.authorize([Role.ADMIN, Role.USER, Role.BRANCH_MANAGER, Role.READ_ONLY]),
    },
    async (request, reply) => {
      const params = z.object({ id: z.string().min(1) }).safeParse(request.params)

      if (!params.success) {
        return reply.code(400).send({ message: 'Id inválido' })
      }

      const opportunity = await fastify.prisma.opportunity.findUnique({
        where: { id: params.data.id },
        include: {
          company: true,
          contact: true,
          ownerUser: true,
          branch: true,
          lostByUser: true,
          contacts: {
            orderBy: [{ isPrimary: 'desc' }, { createdAt: 'asc' }],
            include: {
              contact: true,
              role: true,
            },
          },
          collaborators: {
            include: {
              user: { select: { id: true, fullName: true, email: true } },
              department: { select: { id: true, name: true, key: true } },
            },
          },
          project: true,
          activities: {
            orderBy: { happenedAt: 'desc' },
            take: 20,
          },
          internalTasks: {
            orderBy: [{ neededBy: 'asc' }, { updatedAt: 'desc' }],
            take: 20,
            include: {
              requesterUser: { select: { id: true, fullName: true, email: true } },
              assigneeUser: { select: { id: true, fullName: true, email: true } },
              assigneeDepartment: { select: { id: true, key: true, name: true } },
            },
          },
          commitments: {
            orderBy: [{ dueDate: 'asc' }, { updatedAt: 'desc' }],
            take: 20,
            include: {
              createdByUser: { select: { id: true, fullName: true, email: true } },
              ownerUser: { select: { id: true, fullName: true, email: true } },
            },
          },
          changeProposals: {
            orderBy: { createdAt: 'desc' },
            take: 20,
            include: {
              requesterUser: { select: { id: true, fullName: true, email: true } },
              reviewerUser: { select: { id: true, fullName: true, email: true } },
            },
          },
          _count: {
            select: {
              activities: true,
              internalTasks: true,
              commitments: true,
            },
          },
        },
      })

      if (!opportunity) {
        return reply.code(404).send({ message: 'Oportunidad no encontrada' })
      }

      if (!canViewOpportunity(request.authUser, opportunity)) {
        return reply.code(403).send({
          message:
            'No tenés permisos para ver esta oportunidad. El responsable puede agregarte como colaborador.',
        })
      }

      return { opportunity }
    }
  )

  fastify.post(
    '/opportunities',
    {
      preHandler: fastify.authorize(mutationRoles),
    },
    async (request, reply) => {
      const parsed = opportunityBodySchema.safeParse(request.body)

      if (!parsed.success) {
        return reply.code(400).send({
          message: 'Payload inválido',
          issues: parsed.error.flatten(),
        })
      }

      const stageError = opportunityStageInputError(parsed.data.stage)

      if (stageError) {
        return reply.code(400).send({ message: stageError })
      }

      const company = await ensureCompanyExists(fastify, parsed.data.companyId)

      if (!company) {
        return reply.code(404).send({ message: 'Empresa no encontrada' })
      }

      const ownerUserId = request.authUser.sub
      const participants = await validateOpportunityParticipants(fastify, {
        ...parsed.data,
        ownerUserId,
      })

      if (!participants.ok) {
        return reply.code(400).send({ message: participants.message })
      }

      const primaryContactId =
        participants.contactLinks.find((link) => link.isPrimary)?.contactId ??
        participants.contactIds[0]
      const collaboratorUserIds = normalizeCollaboratorUserIds(
        participants.collaboratorUserIds,
        ownerUserId
      )
      const branchResolution = await resolveOpportunityBranchId(fastify, {
        requestedBranchId: parsed.data.branchId,
        ownerUserId,
        fallbackBranchId: request.authUser.branchId,
      })

      if (!branchResolution.ok) {
        return reply.code(400).send({ message: branchResolution.message })
      }

      const data: Prisma.OpportunityUncheckedCreateInput = {
        ...buildOpportunityData({ ...parsed.data, contactId: primaryContactId, ownerUserId }),
        branchId: branchResolution.branchId,
        contacts: {
          create: participants.contactLinks.map((link) => ({
            contactId: link.contactId,
            roleId: link.roleId,
            isPrimary: link.contactId === primaryContactId,
          })),
        },
        collaborators: {
          create: collaboratorUserIds.map((userId) => ({ userId })),
        },
      }
      const { opportunity, initialActivity } = await fastify.prisma.$transaction(async (tx) => {
        const createdOpportunity = await tx.opportunity.create({
          data,
        })
        const activity = await tx.activity.create({
          data: buildInitialOpportunityActivityData({
            companyId: parsed.data.companyId,
            contactId: primaryContactId,
            opportunityId: createdOpportunity.id,
            title: parsed.data.title,
            notes: parsed.data.notes,
            nextAction: parsed.data.nextAction,
            nextActionDate: parsed.data.nextActionDate,
          }),
        })
        const opportunityWithRelations = await tx.opportunity.findUniqueOrThrow({
          where: { id: createdOpportunity.id },
          include: opportunityInclude(),
        })

        return { opportunity: opportunityWithRelations, initialActivity: activity }
      })

      await syncActivitySnapshots(fastify, {
        contactId: primaryContactId,
        opportunityId: opportunity.id,
      })

      await writeAuditLog(
        fastify,
        request.authUser.sub,
        'opportunity',
        opportunity.id,
        'CREATE',
        data
      )
      await writeAuditLog(
        fastify,
        request.authUser.sub,
        'activity',
        initialActivity.id,
        'CREATE',
        initialActivity
      )

      return reply.code(201).send({ opportunity })
    }
  )

  fastify.patch(
    '/opportunities/:id',
    {
      preHandler: fastify.authorize(mutationRoles),
    },
    async (request, reply) => {
      const params = z.object({ id: z.string().min(1) }).safeParse(request.params)
      const parsed = opportunityBodySchema.partial().safeParse(request.body)

      if (!params.success) {
        return reply.code(400).send({ message: 'Id inválido' })
      }

      if (!parsed.success) {
        return reply.code(400).send({
          message: 'Payload inválido',
          issues: parsed.error.flatten(),
        })
      }

      const stageError = opportunityStageInputError(parsed.data.stage)

      if (stageError) {
        return reply.code(400).send({ message: stageError })
      }

      if (hasActivitySnapshotFields(parsed.data)) {
        return reply.code(400).send({ message: activitySnapshotEditError() })
      }

      const existingOpportunity = await fastify.prisma.opportunity.findUnique({
        where: { id: params.data.id },
      })

      if (!existingOpportunity) {
        return reply.code(404).send({ message: 'Oportunidad no encontrada' })
      }

      if (!canManageOpportunity(request.authUser, existingOpportunity)) {
        return reply.code(403).send({
          message:
            'Solo el responsable principal o un administrador puede modificar esta oportunidad. Como colaborador, enviá una solicitud de cambio al responsable.',
        })
      }

      const requestedOwnerUserId =
        parsed.data.ownerUserId !== undefined ? parsed.data.ownerUserId ?? null : undefined
      const canBackfillMissingOwner =
        request.authUser.role === Role.ADMIN &&
        !existingOpportunity.ownerUserId &&
        Boolean(requestedOwnerUserId)

      if (
        requestedOwnerUserId !== undefined &&
        requestedOwnerUserId !== existingOpportunity.ownerUserId &&
        !canBackfillMissingOwner
      ) {
        return reply.code(409).send({ message: fixedOwnerChangeError('la oportunidad') })
      }

      const nextCompanyId = parsed.data.companyId ?? existingOpportunity.companyId

      if (parsed.data.companyId) {
        const company = await ensureCompanyExists(fastify, parsed.data.companyId)

        if (!company) {
          return reply.code(404).send({ message: 'Empresa no encontrada' })
        }
      }

      const nextContactId =
        parsed.data.contactId !== undefined ? parsed.data.contactId : existingOpportunity.contactId
      const nextContactIds = resolveOpportunityContactIds({
        contactId: nextContactId,
        contactIds: parsed.data.contactIds,
        contactLinks: parsed.data.contactLinks,
      })
      const nextContactLinks = resolveOpportunityContactLinks({
        contactId: nextContactId,
        contactIds: parsed.data.contactIds,
        contactLinks: parsed.data.contactLinks,
      })
      const nextPrimaryContactId =
        nextContactLinks.find((link) => link.isPrimary)?.contactId ?? nextContactIds[0]

      if (nextContactIds.length === 0) {
        return reply.code(400).send({ message: 'La oportunidad necesita al menos un contacto' })
      }

      for (const contactId of nextContactIds) {
        const contact = await ensureContactMatchesCompany(fastify, contactId, nextCompanyId)

        if (!contact) {
          return reply
            .code(400)
            .send({ message: 'Uno o más contactos no pertenecen a la empresa seleccionada' })
        }
      }

      const roleIds = Array.from(
        new Set(
          nextContactLinks
            .map((link) => link.roleId)
            .filter((roleId): roleId is string => Boolean(roleId))
        )
      )

      for (const roleId of roleIds) {
        const role = await ensureActiveContactRole(fastify, roleId)

        if (!role) {
          return reply.code(400).send({ message: 'Uno o más roles de contacto no son válidos' })
        }
      }

      if (parsed.data.ownerUserId) {
        const owner = await ensureActiveUser(fastify, parsed.data.ownerUserId)

        if (!owner) {
          return reply.code(400).send({ message: 'Responsable inválido' })
        }
      }

      const nextOwnerUserId =
        requestedOwnerUserId !== undefined ? requestedOwnerUserId : existingOpportunity.ownerUserId
      const branchResolution = await resolveOpportunityBranchId(fastify, {
        requestedBranchId: parsed.data.branchId,
        ownerUserId: nextOwnerUserId,
        fallbackBranchId: existingOpportunity.branchId,
      })

      if (!branchResolution.ok) {
        return reply.code(400).send({ message: branchResolution.message })
      }

      const collaboratorUserIds =
        parsed.data.collaboratorUserIds !== undefined
          ? normalizeCollaboratorUserIds(parsed.data.collaboratorUserIds, nextOwnerUserId)
          : null

      if (collaboratorUserIds) {
        for (const userId of collaboratorUserIds) {
          const user = await ensureActiveUser(fastify, userId)

          if (!user) {
            return reply.code(400).send({ message: 'Uno o más colaboradores no son válidos' })
          }
        }
      }

      const nextPotentialValue =
        parsed.data.potentialValue !== undefined
          ? parsed.data.potentialValue
          : existingOpportunity.potentialValue.toNumber()
      const nextProbability =
        parsed.data.probability !== undefined
          ? parsed.data.probability
          : existingOpportunity.probability

      const data: Prisma.OpportunityUncheckedUpdateInput = {
        ...(parsed.data.companyId ? { companyId: parsed.data.companyId } : {}),
        ...(parsed.data.contactId !== undefined ||
        parsed.data.contactIds !== undefined ||
        parsed.data.contactLinks !== undefined
          ? { contactId: nextPrimaryContactId }
          : {}),
        ...(parsed.data.ownerUserId !== undefined
          ? { ownerUserId: nextOwnerUserId }
          : {}),
        ...(parsed.data.branchId !== undefined ? { branchId: branchResolution.branchId } : {}),
        ...(parsed.data.title ? { title: normalizeRequiredText(parsed.data.title) } : {}),
        ...(parsed.data.stage ? { stage: parsed.data.stage } : {}),
        ...(parsed.data.priority ? { priority: parsed.data.priority } : {}),
        ...(parsed.data.probability !== undefined ? { probability: parsed.data.probability } : {}),
        ...(parsed.data.potentialValue !== undefined
          ? { potentialValue: toDecimal(parsed.data.potentialValue)! }
          : {}),
        ...(parsed.data.currency ? { currency: parsed.data.currency } : {}),
        weightedAmount: toWeightedAmount(nextPotentialValue, nextProbability)!,
        ...(parsed.data.notes !== undefined ? { notes: normalizeOptionalText(parsed.data.notes) } : {}),
        ...(parsed.data.score !== undefined ? { score: parsed.data.score ?? 0 } : {}),
      }

      const opportunity = await fastify.prisma.$transaction(async (tx) => {
        const updatedOpportunity = await tx.opportunity.update({
          where: { id: params.data.id },
          data,
        })

        if (
          parsed.data.contactId !== undefined ||
          parsed.data.contactIds !== undefined ||
          parsed.data.contactLinks !== undefined
        ) {
          await tx.opportunityContact.deleteMany({
            where: { opportunityId: updatedOpportunity.id },
          })
          await tx.opportunityContact.createMany({
            data: nextContactLinks.map((link) => ({
              opportunityId: updatedOpportunity.id,
              contactId: link.contactId,
              roleId: link.roleId,
              isPrimary: link.contactId === nextPrimaryContactId,
            })),
            skipDuplicates: true,
          })
        }

        if (collaboratorUserIds) {
          await tx.opportunityCollaborator.deleteMany({
            where: { opportunityId: updatedOpportunity.id },
          })
          await tx.opportunityCollaborator.createMany({
            data: collaboratorUserIds.map((userId) => ({
              opportunityId: updatedOpportunity.id,
              userId,
            })),
            skipDuplicates: true,
          })
        }

        return tx.opportunity.findUniqueOrThrow({
          where: { id: updatedOpportunity.id },
          include: opportunityInclude(),
        })
      })

      await writeAuditLog(
        fastify,
        request.authUser.sub,
        'opportunity',
        opportunity.id,
        request.authUser.role === Role.ADMIN ? 'ADMIN_UPDATE' : 'UPDATE',
        data
      )

      return { opportunity }
    }
  )

  fastify.post(
    '/opportunities/:id/change-proposals',
    {
      preHandler: fastify.authorize(mutationRoles),
    },
    async (request, reply) => {
      const params = z.object({ id: z.string().min(1) }).safeParse(request.params)
      const parsed = opportunityBodySchema.partial().safeParse(request.body)

      if (!params.success) {
        return reply.code(400).send({ message: 'Id inválido' })
      }

      if (!parsed.success) {
        return reply.code(400).send({
          message: 'Payload inválido',
          issues: parsed.error.flatten(),
        })
      }

      const stageError = opportunityStageInputError(parsed.data.stage)

      if (stageError) {
        return reply.code(400).send({ message: stageError })
      }

      if (hasActivitySnapshotFields(parsed.data)) {
        return reply.code(400).send({ message: activitySnapshotEditError() })
      }

      const existingOpportunity = await fastify.prisma.opportunity.findUnique({
        where: { id: params.data.id },
        include: {
          contacts: true,
          collaborators: true,
          ownerUser: { select: { id: true, fullName: true, email: true } },
        },
      })

      if (!existingOpportunity) {
        return reply.code(404).send({ message: 'Oportunidad no encontrada' })
      }

      if (!canViewOpportunity(request.authUser, existingOpportunity)) {
        return reply.code(403).send({
          message:
            'No tenés permisos para ver esta oportunidad. El responsable puede agregarte como colaborador.',
        })
      }

      if (canManageOpportunity(request.authUser, existingOpportunity)) {
        return reply.code(400).send({
          message: 'El responsable principal o un administrador debe editar directamente, no proponer cambios.',
        })
      }

      if (!existingOpportunity.ownerUserId) {
        return reply.code(409).send({
          message: 'La oportunidad no tiene responsable principal para revisar propuestas.',
        })
      }

      if (
        parsed.data.ownerUserId !== undefined &&
        (parsed.data.ownerUserId ?? null) !== existingOpportunity.ownerUserId
      ) {
        return reply.code(409).send({ message: fixedOwnerChangeError('la oportunidad') })
      }

      const plan = await buildOpportunityPatchPlan(fastify, existingOpportunity, parsed.data)

      if (!plan.ok) {
        return reply.code(plan.statusCode).send({ message: plan.message })
      }

      const beforePayload = opportunitySnapshot(existingOpportunity)
      const afterPayload = mergeOpportunitySnapshot(beforePayload, parsed.data, plan)
      const diffPayload = buildDiffPayload(beforePayload, afterPayload)

      if (diffPayload.changes.length === 0) {
        return reply.code(400).send({ message: 'No hay cambios para proponer' })
      }

      const requester = await fastify.prisma.user.findUnique({
        where: { id: request.authUser.sub },
        select: { fullName: true },
      })

      const proposal = await fastify.prisma.changeProposal.create({
        data: {
          entityType: ChangeProposalEntityType.OPPORTUNITY,
          opportunityId: existingOpportunity.id,
          requesterUserId: request.authUser.sub,
          reviewerUserId: existingOpportunity.ownerUserId,
          title: `Propuesta de cambio: ${existingOpportunity.title}`,
          beforePayload: toJsonValue(beforePayload),
          afterPayload: toJsonValue(afterPayload),
          diffPayload: toJsonValue(diffPayload),
        },
        include: {
          requesterUser: { select: { id: true, fullName: true, email: true } },
          reviewerUser: { select: { id: true, fullName: true, email: true } },
        },
      })

      await createChangeProposalNotification(fastify, {
        changeProposalId: proposal.id,
        entityType: ChangeProposalEntityType.OPPORTUNITY,
        reviewerUserId: existingOpportunity.ownerUserId,
        requesterName: requester?.fullName ?? 'Un colaborador',
        entityTitle: existingOpportunity.title,
        opportunityId: existingOpportunity.id,
      })
      await writeAuditLog(
        fastify,
        request.authUser.sub,
        'change-proposal',
        proposal.id,
        'CREATE',
        proposal
      )

      return reply.code(201).send({ proposal })
    }
  )

  fastify.patch(
    '/opportunities/:id/change-proposals/:proposalId/review',
    {
      preHandler: fastify.authorize(mutationRoles),
    },
    async (request, reply) => {
      const params = changeProposalParamsSchema.safeParse(request.params)
      const parsed = changeProposalReviewSchema.safeParse(request.body)

      if (!params.success) {
        return reply.code(400).send({ message: 'Id inválido' })
      }

      if (!parsed.success) {
        return reply.code(400).send({
          message: 'Payload inválido',
          issues: parsed.error.flatten(),
        })
      }

      const proposal = await fastify.prisma.changeProposal.findFirst({
        where: {
          id: params.data.proposalId,
          opportunityId: params.data.id,
        },
      })

      if (!proposal) {
        return reply.code(404).send({ message: 'Propuesta no encontrada' })
      }

      if (proposal.status !== ChangeProposalStatus.PENDIENTE) {
        return reply.code(409).send({ message: 'La propuesta ya fue revisada' })
      }

      const existingOpportunity = await fastify.prisma.opportunity.findUnique({
        where: { id: params.data.id },
        include: { contacts: true, collaborators: true },
      })

      if (!existingOpportunity) {
        return reply.code(404).send({ message: 'Oportunidad no encontrada' })
      }

      if (!canManageOpportunity(request.authUser, existingOpportunity)) {
        return reply.code(403).send({
          message: 'Solo el responsable principal o un administrador puede revisar esta propuesta.',
        })
      }

      const response = normalizeOptionalText(parsed.data.response)

      if (parsed.data.decision === 'REJECT') {
        const updatedProposal = await fastify.prisma.changeProposal.update({
          where: { id: proposal.id },
          data: {
            status: ChangeProposalStatus.RECHAZADA,
            response,
            reviewerUserId: request.authUser.sub,
            reviewedAt: new Date(),
          },
        })
        await resolveChangeProposalNotifications(fastify, proposal.id)
        await writeAuditLog(
          fastify,
          request.authUser.sub,
          'change-proposal',
          proposal.id,
          'REJECT',
          updatedProposal
        )

        return { proposal: updatedProposal }
      }

      const afterPayload = opportunityBodySchema.partial().safeParse(proposal.afterPayload)

      if (!afterPayload.success) {
        return reply.code(409).send({
          message: 'La propuesta guardada ya no es válida para aplicar',
          issues: afterPayload.error.flatten(),
        })
      }

      const plan = await buildOpportunityPatchPlan(fastify, existingOpportunity, afterPayload.data)

      if (!plan.ok) {
        return reply.code(plan.statusCode).send({ message: plan.message })
      }

      const opportunity = await applyOpportunityPatchPlan(fastify, existingOpportunity.id, plan)
      const updatedProposal = await fastify.prisma.changeProposal.update({
        where: { id: proposal.id },
        data: {
          status: ChangeProposalStatus.APROBADA,
          response,
          reviewerUserId: request.authUser.sub,
          reviewedAt: new Date(),
        },
        include: {
          requesterUser: { select: { id: true, fullName: true, email: true } },
          reviewerUser: { select: { id: true, fullName: true, email: true } },
        },
      })
      await resolveChangeProposalNotifications(fastify, proposal.id)
      await writeAuditLog(
        fastify,
        request.authUser.sub,
        'opportunity',
        opportunity.id,
        'APPROVE_CHANGE_PROPOSAL',
        { proposalId: proposal.id, changes: proposal.diffPayload }
      )
      await writeAuditLog(
        fastify,
        request.authUser.sub,
        'change-proposal',
        proposal.id,
        'APPROVE',
        updatedProposal
      )

      return { proposal: updatedProposal, opportunity }
    }
  )

  fastify.delete(
    '/opportunities/:id',
    {
      preHandler: fastify.authorize(mutationRoles),
    },
    async (request, reply) => {
      const params = z.object({ id: z.string().min(1) }).safeParse(request.params)

      if (!params.success) {
        return reply.code(400).send({ message: 'Id inválido' })
      }

      const opportunity = await fastify.prisma.opportunity.findUnique({
        where: { id: params.data.id },
        select: {
          id: true,
          title: true,
          companyId: true,
          contactId: true,
          ownerUserId: true,
        },
      })

      if (!opportunity) {
        return reply.code(404).send({ message: 'Oportunidad no encontrada' })
      }

      if (!canManageOpportunity(request.authUser, opportunity)) {
        return reply.code(403).send({
          message:
            'Solo el responsable principal o un administrador puede eliminar esta oportunidad.',
        })
      }

      await fastify.prisma.opportunity.delete({
        where: { id: params.data.id },
      })

      await writeAuditLog(
        fastify,
        request.authUser.sub,
        'opportunity',
        opportunity.id,
        request.authUser.role === Role.ADMIN ? 'ADMIN_DELETE' : 'DELETE',
        opportunity
      )

      return reply.code(204).send()
    }
  )

  fastify.post(
    '/opportunities/:id/lost',
    {
      preHandler: fastify.authorize(mutationRoles),
    },
    async (request, reply) => {
      const params = z.object({ id: z.string().min(1) }).safeParse(request.params)
      const parsed = lostOpportunityBodySchema.safeParse(request.body)

      if (!params.success) {
        return reply.code(400).send({ message: 'Id inválido' })
      }

      if (!parsed.success) {
        return reply.code(400).send({
          message: 'Payload inválido',
          issues: parsed.error.flatten(),
        })
      }

      const opportunity = await fastify.prisma.opportunity.findUnique({
        where: { id: params.data.id },
        include: { project: true },
      })

      if (!opportunity) {
        return reply.code(404).send({ message: 'Oportunidad no encontrada' })
      }

      if (!canManageOpportunity(request.authUser, opportunity)) {
        return reply.code(403).send({
          message: 'Solo el responsable principal o un administrador puede dar por perdida esta oportunidad.',
        })
      }

      if (opportunity.project) {
        return reply.code(409).send({
          message: 'Esta oportunidad ya tiene proyecto asociado y no puede darse por perdida.',
        })
      }

      const updatedOpportunity = await fastify.prisma.opportunity.update({
        where: { id: opportunity.id },
        data: {
          stage: OpportunityStage.NEGOCIACION,
          lostAt: new Date(),
          lostByUserId: request.authUser.sub,
          lostReason: normalizeRequiredText(parsed.data.reason),
          lostNotes: normalizeOptionalText(parsed.data.notes),
        },
        include: opportunityInclude(),
      })

      await writeAuditLog(
        fastify,
        request.authUser.sub,
        'opportunity',
        updatedOpportunity.id,
        request.authUser.role === Role.ADMIN ? 'ADMIN_MARK_LOST' : 'MARK_LOST',
        {
          reason: updatedOpportunity.lostReason,
          notes: updatedOpportunity.lostNotes,
        }
      )

      return { opportunity: updatedOpportunity }
    }
  )

  fastify.post(
    '/opportunities/:id/reopen',
    {
      preHandler: fastify.authorize(mutationRoles),
    },
    async (request, reply) => {
      const params = z.object({ id: z.string().min(1) }).safeParse(request.params)

      if (!params.success) {
        return reply.code(400).send({ message: 'Id inválido' })
      }

      const opportunity = await fastify.prisma.opportunity.findUnique({
        where: { id: params.data.id },
        include: { project: true },
      })

      if (!opportunity) {
        return reply.code(404).send({ message: 'Oportunidad no encontrada' })
      }

      if (!canManageOpportunity(request.authUser, opportunity)) {
        return reply.code(403).send({
          message: 'Solo el responsable principal o un administrador puede reabrir esta oportunidad.',
        })
      }

      if (!opportunity.lostAt) {
        return reply.code(409).send({ message: 'La oportunidad no está marcada como perdida' })
      }

      if (opportunity.project) {
        return reply.code(409).send({
          message: 'Esta oportunidad ya tiene proyecto asociado y no puede volver al pipeline.',
        })
      }

      const updatedOpportunity = await fastify.prisma.opportunity.update({
        where: { id: opportunity.id },
        data: {
          stage: isActivePipelineStage(opportunity.stage)
            ? opportunity.stage
            : OpportunityStage.NEGOCIACION,
          lostAt: null,
          lostByUserId: null,
          lostReason: null,
          lostNotes: null,
        },
        include: opportunityInclude(),
      })

      await writeAuditLog(
        fastify,
        request.authUser.sub,
        'opportunity',
        updatedOpportunity.id,
        request.authUser.role === Role.ADMIN ? 'ADMIN_REOPEN_LOST' : 'REOPEN_LOST',
        { previousLostAt: opportunity.lostAt, previousReason: opportunity.lostReason }
      )

      return { opportunity: updatedOpportunity }
    }
  )
}
