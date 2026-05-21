import { OpportunityStage, Prisma, Role } from '@prisma/client'
import type { FastifyInstance } from 'fastify'

export const mutationRoles = [Role.ADMIN, Role.USER, Role.BRANCH_MANAGER]
export const activeOpportunityStages = [
  OpportunityStage.NUEVO,
  OpportunityStage.CONTACTADO,
  OpportunityStage.CALIFICADO,
  OpportunityStage.PROPUESTA_ENVIADA,
  OpportunityStage.NEGOCIACION,
] as const

const activeOpportunityStageSet = new Set<OpportunityStage>(activeOpportunityStages)

export function hasGlobalReadAccess(role: Role) {
  return role === Role.ADMIN || role === Role.READ_ONLY
}

export function isActivePipelineStage(stage: OpportunityStage) {
  return activeOpportunityStageSet.has(stage)
}

export function opportunityStageInputError(stage?: OpportunityStage | null) {
  if (!stage || isActivePipelineStage(stage)) {
    return null
  }

  return `Etapa comercial no válida para el pipeline. Usá una de estas etapas: ${activeOpportunityStages.join(', ')}.`
}

export function normalizeRequiredText(value: string) {
  return value.trim().replace(/\s+/g, ' ')
}

export function normalizeOptionalText(value?: string | null) {
  if (!value) {
    return null
  }

  const normalized = value.trim().replace(/\s+/g, ' ')
  return normalized.length > 0 ? normalized : null
}

const cabaLocationAliases = new Set([
  'caba',
  'c a b a',
  'capital federal',
  'ciudad de buenos aires',
  'ciudad autonoma buenos aires',
  'ciudad autonoma de buenos aires',
  'ciudad autonoma de bs as',
])

function normalizeLocationLookup(value: string) {
  return value
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, ' ')
    .trim()
    .replace(/\s+/g, ' ')
}

export function normalizeLocationText(value?: string | null) {
  const normalized = normalizeOptionalText(value)

  if (!normalized) {
    return null
  }

  return cabaLocationAliases.has(normalizeLocationLookup(normalized)) ? 'C.A.B.A' : normalized
}

export function toDecimal(value?: number | string | Prisma.Decimal | null) {
  if (value === null || value === undefined || value === '') {
    return null
  }

  return new Prisma.Decimal(value)
}

export function toWeightedAmount(
  potentialValue?: number | string | Prisma.Decimal | null,
  probability?: number | null
) {
  const decimalValue = toDecimal(potentialValue)

  if (!decimalValue || probability === null || probability === undefined) {
    return null
  }

  return decimalValue.mul(probability).div(100).toDecimalPlaces(2)
}

export function buildTaxAmounts(
  amountNet: number | string | Prisma.Decimal,
  taxPercent: number | string | Prisma.Decimal = 0
) {
  const net = new Prisma.Decimal(amountNet)
  const taxRate = new Prisma.Decimal(taxPercent)
  const taxAmount = net.mul(taxRate).div(100).toDecimalPlaces(2)
  const amountGross = net.plus(taxAmount).toDecimalPlaces(2)

  return {
    amountNet: net.toDecimalPlaces(2),
    taxPercent: taxRate.toDecimalPlaces(2),
    taxAmount,
    amountGross,
  }
}

export async function writeAuditLog(
  fastify: FastifyInstance,
  actorUserId: string | null | undefined,
  entityType: string,
  entityId: string,
  action: string,
  payload?: unknown
) {
  await fastify.prisma.auditLog.create({
    data: {
      actorUserId: actorUserId ?? null,
      entityType,
      entityId,
      action,
      payload: payload ? (payload as Prisma.InputJsonValue) : undefined,
    },
  })
}

export async function syncActivitySnapshots(
  fastify: FastifyInstance,
  params: {
    contactId?: string | null
    opportunityId?: string | null
    projectId?: string | null
  }
) {
  const { contactId, opportunityId, projectId } = params

  if (contactId) {
    const latestContactActivity = await fastify.prisma.activity.findFirst({
      where: {
        OR: [
          { contactId },
          { contacts: { some: { contactId } } },
        ],
      },
      orderBy: [{ happenedAt: 'desc' }, { updatedAt: 'desc' }],
      select: { happenedAt: true },
    })
    const latestContactNextAction = await fastify.prisma.activity.findFirst({
      where: {
        AND: [
          {
            OR: [
              { contactId },
              { contacts: { some: { contactId } } },
            ],
          },
          {
            OR: [{ nextAction: { not: null } }, { nextActionDate: { not: null } }],
          },
        ],
      },
      orderBy: [{ happenedAt: 'desc' }, { updatedAt: 'desc' }],
      select: { nextAction: true, nextActionDate: true },
    })

    await fastify.prisma.contact.update({
      where: { id: contactId },
      data: {
        lastActivityDate: latestContactActivity?.happenedAt ?? null,
        nextAction: latestContactNextAction?.nextAction ?? null,
        nextActionDate: latestContactNextAction?.nextActionDate ?? null,
      },
    })
  }

  if (opportunityId) {
    const latestOpportunityActivity = await fastify.prisma.activity.findFirst({
      where: { opportunityId },
      orderBy: [{ happenedAt: 'desc' }, { updatedAt: 'desc' }],
      select: { happenedAt: true },
    })
    const latestOpportunityNextAction = await fastify.prisma.activity.findFirst({
      where: {
        opportunityId,
        OR: [{ nextAction: { not: null } }, { nextActionDate: { not: null } }],
      },
      orderBy: [{ happenedAt: 'desc' }, { updatedAt: 'desc' }],
      select: { nextAction: true, nextActionDate: true },
    })

    await fastify.prisma.opportunity.update({
      where: { id: opportunityId },
      data: {
        lastActivityDate: latestOpportunityActivity?.happenedAt ?? null,
        nextAction: latestOpportunityNextAction?.nextAction ?? null,
        nextActionDate: latestOpportunityNextAction?.nextActionDate ?? null,
      },
    })
  }

  if (projectId) {
    const latestProjectActivity = await fastify.prisma.activity.findFirst({
      where: { projectId },
      orderBy: { happenedAt: 'desc' },
      select: { happenedAt: true, nextAction: true, nextActionDate: true },
    })

    if (latestProjectActivity?.nextAction || latestProjectActivity?.nextActionDate) {
      await fastify.prisma.project.update({
        where: { id: projectId },
        data: {
          updatedAt: new Date(),
        },
      })
    }
  }
}

export async function ensureCompanyExists(fastify: FastifyInstance, companyId: string) {
  const company = await fastify.prisma.company.findUnique({
    where: { id: companyId },
    select: { id: true, name: true },
  })

  return company
}

export async function ensureContactMatchesCompany(
  fastify: FastifyInstance,
  contactId: string,
  companyId: string
) {
  return fastify.prisma.contact.findFirst({
    where: {
      id: contactId,
      companyId,
    },
    select: {
      id: true,
      companyId: true,
      fullName: true,
    },
  })
}

export async function ensureOpportunityMatchesCompany(
  fastify: FastifyInstance,
  opportunityId: string,
  companyId: string
) {
  return fastify.prisma.opportunity.findFirst({
    where: {
      id: opportunityId,
      companyId,
    },
    select: {
      id: true,
      companyId: true,
      contactId: true,
      title: true,
      contacts: {
        select: {
          contactId: true,
        },
      },
    },
  })
}

export async function ensureProjectMatchesCompany(
  fastify: FastifyInstance,
  projectId: string,
  companyId: string
) {
  return fastify.prisma.project.findFirst({
    where: {
      id: projectId,
      companyId,
    },
    select: {
      id: true,
      companyId: true,
      opportunityId: true,
      title: true,
    },
  })
}

export async function ensureActiveUser(fastify: FastifyInstance, userId: string) {
  return fastify.prisma.user.findFirst({
    where: {
      id: userId,
      isActive: true,
    },
    select: {
      id: true,
      fullName: true,
      departmentId: true,
      branchId: true,
    },
  })
}

export async function ensureActiveBranch(fastify: FastifyInstance, branchId: string) {
  return fastify.prisma.branch.findFirst({
    where: {
      id: branchId,
      isActive: true,
    },
    select: {
      id: true,
      name: true,
      key: true,
    },
  })
}

export async function ensureActiveDepartment(fastify: FastifyInstance, departmentId: string) {
  return fastify.prisma.department.findFirst({
    where: {
      id: departmentId,
      isActive: true,
    },
    select: {
      id: true,
      name: true,
      key: true,
    },
  })
}
