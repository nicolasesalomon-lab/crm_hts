import {
  AttachmentStorageProvider,
  ChangeProposalEntityType,
  ChangeProposalStatus,
  Currency,
  NotificationSeverity,
  NotificationStatus,
  OpportunityStage,
  Prisma,
  ProjectDocumentType,
  ProjectStatus,
  Role,
} from '@prisma/client'
import { randomUUID } from 'node:crypto'
import type { FastifyPluginAsync } from 'fastify'
import { z } from 'zod'
import {
  buildDiffPayload,
  createChangeProposalNotification,
  resolveChangeProposalNotifications,
  toJsonValue,
} from '../change-proposals/shared.js'
import {
  type AttachmentStorageAdapter,
  getAttachmentStorage,
  getDefaultAttachmentStorage,
  sanitizeAttachmentFileName,
  UnsupportedAttachmentStorageError,
} from '../../lib/attachment-storage.js'
import {
  buildTaxAmounts,
  ensureActiveBranch,
  ensureActiveUser,
  ensureCompanyExists,
  hasGlobalReadAccess,
  mutationRoles,
  normalizeOptionalText,
  normalizeRequiredText,
  writeAuditLog,
} from '../crm/shared.js'

const projectQuerySchema = z.object({
  q: z.string().trim().optional(),
  companyId: z.string().trim().optional(),
  opportunityId: z.string().trim().optional(),
  ownerUserId: z.string().trim().optional(),
  status: z.nativeEnum(ProjectStatus).optional(),
  currency: z.nativeEnum(Currency).optional(),
})

const projectBodySchema = z.object({
  opportunityId: z.string().min(1),
  ownerUserId: z.string().optional().nullable(),
  branchId: z.string().optional().nullable(),
  collaboratorUserIds: z.array(z.string().min(1)).optional(),
  title: z.string().min(2).optional(),
  status: z.nativeEnum(ProjectStatus).optional(),
  currency: z.nativeEnum(Currency).optional(),
  amountNet: z.coerce.number().nonnegative(),
  taxPercent: z.coerce.number().min(0).max(100).optional(),
  discountPercent: z.coerce.number().min(0).max(100).optional(),
  purchaseOrderNumber: z.string().optional().nullable(),
  purchaseOrderDate: z.coerce.date().optional().nullable(),
  purchaseOrderPaymentTerm: z.string().optional().nullable(),
  invoiceNumber: z.string().optional().nullable(),
  invoiceDate: z.coerce.date().optional().nullable(),
  invoiceDueDate: z.coerce.date().optional().nullable(),
  billingNotes: z.string().optional().nullable(),
  collectedAmount: z.coerce.number().nonnegative().optional().nullable(),
  collectionExchangeRate: z.coerce.number().positive().optional().nullable(),
  expectedDeliveryDate: z.coerce.date().optional().nullable(),
  committedDeliveryDate: z.coerce.date().optional().nullable(),
  startedAt: z.coerce.date().optional(),
  deliveredAt: z.coerce.date().optional().nullable(),
  finalizedAt: z.coerce.date().optional().nullable(),
  collectedAt: z.coerce.date().optional().nullable(),
  closedAt: z.coerce.date().optional().nullable(),
  notes: z.string().optional().nullable(),
})

const projectPatchSchema = projectBodySchema.partial()

const convertOpportunitySchema = projectBodySchema
  .omit({ opportunityId: true })
  .partial()
  .extend({
    amountNet: z.coerce.number().nonnegative().optional(),
  })
const projectConversionRequestDocumentSchema = z.object({
  storageProvider: z.nativeEnum(AttachmentStorageProvider),
  storageKey: z.string().min(1),
  fileName: z.string().min(1),
  mimeType: z.string().min(1),
  sizeBytes: z.coerce.number().int().nonnegative(),
})
const projectConversionRequestPayloadSchema = z.object({
  requestType: z.literal('PROJECT_CONVERSION'),
  project: convertOpportunitySchema.extend({
    title: z.string().min(2),
    amountNet: z.coerce.number().nonnegative(),
    currency: z.nativeEnum(Currency),
    ownerUserId: z.string().optional().nullable(),
    collaboratorUserIds: z.array(z.string().min(1)).optional(),
    purchaseOrderNumber: z.string().min(1),
    purchaseOrderDate: z.coerce.date(),
    purchaseOrderPaymentTerm: z.string().min(1),
  }),
  purchaseOrderDocument: projectConversionRequestDocumentSchema,
})

const projectParamsSchema = z.object({ id: z.string().min(1) })
const documentParamsSchema = z.object({
  id: z.string().min(1),
  documentId: z.string().min(1),
})
const changeProposalParamsSchema = z.object({
  id: z.string().min(1),
  proposalId: z.string().min(1),
})
const changeProposalReviewSchema = z.object({
  decision: z.enum(['APPROVE', 'REJECT']),
  response: z.string().optional().nullable(),
})
const closureReviewSchema = changeProposalReviewSchema.extend({
  collectedAmount: z.coerce.number().positive().optional().nullable(),
  collectionExchangeRate: z.coerce.number().positive().optional().nullable(),
})
const invoiceUploadSchema = z.object({
  invoiceNumber: z.string().trim().min(1, 'Cargá el número de factura'),
  invoiceDate: z.coerce.date(),
  invoiceDueDate: z.coerce.date(),
  billingNotes: z.string().optional().nullable(),
})
const deliveryUploadSchema = z.object({
  deliveredAt: z.coerce.date().optional().nullable(),
})

const MANAGER_APPROVAL_TYPES = {
  conversion: 'APROBACION_GERENCIA_CONVERSION',
  discount: 'DESCUENTO_APROBADO',
  deliveryDate: 'FECHA_ENTREGA_APROBADA',
} as const
const PROJECT_CONVERSION_REQUEST_NOTIFICATION_TYPE = 'PROJECT_CONVERSION_REQUEST'
const PROJECT_CLOSURE_REQUEST_NOTIFICATION_TYPE = 'PROJECT_CLOSURE_REQUEST'
const PROJECT_FIDELIZATION_NOTIFICATION_TYPE = 'PROJECT_FIDELIZATION_FOLLOW_UP'

function projectAccessWhere(authUser: { sub: string; role: Role; branchId?: string | null }): Prisma.ProjectWhereInput {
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

function canViewProject(
  authUser: { sub: string; role: Role; branchId?: string | null },
  project: { ownerUserId: string | null; branchId?: string | null; collaborators?: Array<{ userId: string }> }
) {
  return (
    hasGlobalReadAccess(authUser.role) ||
    (authUser.role === Role.BRANCH_MANAGER &&
      Boolean(authUser.branchId && project.branchId === authUser.branchId)) ||
    project.ownerUserId === authUser.sub ||
    Boolean(project.collaborators?.some((collaborator) => collaborator.userId === authUser.sub))
  )
}

function canReviewProjectClosure(
  authUser: { role: Role; branchId?: string | null },
  project: { branchId: string | null }
) {
  return (
    authUser.role === Role.ADMIN ||
    (authUser.role === Role.BRANCH_MANAGER &&
      Boolean(authUser.branchId && authUser.branchId === project.branchId))
  )
}

function canReviewProjectConversion(
  authUser: { role: Role; branchId?: string | null },
  input: { branchId: string | null }
) {
  return (
    authUser.role === Role.ADMIN ||
    (authUser.role === Role.BRANCH_MANAGER &&
      Boolean(authUser.branchId && authUser.branchId === input.branchId))
  )
}

function canManageOwnedResource(
  authUser: { sub: string; role: Role },
  resource: { ownerUserId: string | null }
) {
  return authUser.role === Role.ADMIN || resource.ownerUserId === authUser.sub
}

function normalizeCollaboratorUserIds(userIds: string[] | undefined, ownerUserId: string | null) {
  return Array.from(new Set(userIds ?? [])).filter((userId) => userId !== ownerUserId)
}

function fixedOwnerChangeError(entityLabel: string) {
  return `El responsable principal de ${entityLabel} queda fijo. Solo puede modificar colaboradores, no transferir la titularidad.`
}

function normalizeApprovalType(type: string) {
  return type.trim().toUpperCase().replace(/\s+/g, '_')
}

function projectInclude() {
  return {
    company: {
      select: { id: true, name: true },
    },
    opportunity: {
      select: { id: true, title: true, stage: true, contactId: true },
    },
    ownerUser: {
      select: { id: true, fullName: true, email: true },
    },
    branch: {
      select: { id: true, key: true, name: true },
    },
    collaborators: {
      include: {
        user: { select: { id: true, fullName: true, email: true } },
        department: { select: { id: true, name: true, key: true } },
      },
    },
    _count: {
      select: {
        activities: true,
        internalTasks: true,
        commitments: true,
        documents: true,
      },
    },
  } satisfies Prisma.ProjectInclude
}

function buildProjectData(
  input: z.infer<typeof projectBodySchema> | z.infer<typeof convertOpportunitySchema>,
  fallback: {
    opportunityId: string
    companyId: string
    title: string
    ownerUserId?: string | null
    branchId?: string | null
    currency?: Currency
    amountNet?: number | string | Prisma.Decimal
  }
) {
  const amountNet = input.amountNet ?? fallback.amountNet ?? 0
  const amounts = buildTaxAmounts(amountNet, input.taxPercent ?? 0)

  return {
    opportunityId: fallback.opportunityId,
    companyId: fallback.companyId,
    ownerUserId: input.ownerUserId !== undefined ? input.ownerUserId : fallback.ownerUserId ?? null,
    branchId: input.branchId !== undefined ? input.branchId : fallback.branchId ?? null,
    title: input.title ? normalizeRequiredText(input.title) : fallback.title,
    status: input.status ?? ProjectStatus.ACTIVO,
    currency: input.currency ?? fallback.currency ?? Currency.USD,
    ...amounts,
    discountPercent: input.discountPercent ?? 0,
    purchaseOrderNumber: normalizeOptionalText(input.purchaseOrderNumber),
    purchaseOrderDate: input.purchaseOrderDate ?? null,
    purchaseOrderPaymentTerm: normalizeOptionalText(input.purchaseOrderPaymentTerm),
    invoiceNumber: normalizeOptionalText(input.invoiceNumber),
    invoiceDate: input.invoiceDate ?? null,
    invoiceDueDate: input.invoiceDueDate ?? null,
    billingNotes: normalizeOptionalText(input.billingNotes),
    collectedAmount: input.collectedAmount ?? null,
    collectionExchangeRate: input.collectionExchangeRate ?? null,
    expectedDeliveryDate: input.expectedDeliveryDate ?? null,
    committedDeliveryDate: input.committedDeliveryDate ?? null,
    startedAt: input.startedAt ?? new Date(),
    deliveredAt: input.deliveredAt ?? null,
    finalizedAt: input.finalizedAt ?? null,
    collectedAt: input.collectedAt ?? null,
    closedAt: input.closedAt ?? null,
    notes: normalizeOptionalText(input.notes),
  }
}

async function assertAssignableUsers(
  fastify: Parameters<FastifyPluginAsync>[0],
  userIds: string[]
) {
  if (userIds.length === 0) {
    return true
  }

  const users = await fastify.prisma.user.findMany({
    where: { id: { in: userIds }, isActive: true },
    select: { id: true },
  })

  return users.length === new Set(userIds).size
}

async function resolveProjectBranchId(
  fastify: Parameters<FastifyPluginAsync>[0],
  input: {
    requestedBranchId?: string | null
    opportunityBranchId?: string | null
    ownerUserId?: string | null
    fallbackBranchId?: string | null
  }
) {
  if (input.requestedBranchId) {
    const branch = await ensureActiveBranch(fastify, input.requestedBranchId)

    if (!branch) {
      return { ok: false as const, message: 'Sucursal inválida' }
    }

    return { ok: true as const, branchId: input.requestedBranchId }
  }

  if (input.opportunityBranchId) {
    return { ok: true as const, branchId: input.opportunityBranchId }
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

async function hasConfirmedApproval(
  fastify: Parameters<FastifyPluginAsync>[0],
  params: {
    type: string
    opportunityId?: string | null
    projectId?: string | null
  }
) {
  const commitment = await fastify.prisma.commitment.findFirst({
    where: {
      type: normalizeApprovalType(params.type),
      status: 'CONFIRMADO',
      ...(params.opportunityId ? { opportunityId: params.opportunityId } : {}),
      ...(params.projectId ? { projectId: params.projectId } : {}),
    },
    select: { id: true },
  })

  return Boolean(commitment)
}

async function hasPurchaseOrderDocument(
  fastify: Parameters<FastifyPluginAsync>[0],
  projectId: string
) {
  const document = await fastify.prisma.projectDocument.findFirst({
    where: {
      projectId,
      documentType: ProjectDocumentType.PURCHASE_ORDER,
    },
    select: { id: true },
  })

  return Boolean(document)
}

function validatePurchaseOrderFields(input: {
  purchaseOrderNumber?: string | null
  purchaseOrderDate?: Date | null
  purchaseOrderPaymentTerm?: string | null
}) {
  if (!normalizeOptionalText(input.purchaseOrderNumber)) {
    return 'La orden de compra necesita número'
  }

  if (!input.purchaseOrderDate) {
    return 'La orden de compra necesita fecha'
  }

  if (!normalizeOptionalText(input.purchaseOrderPaymentTerm)) {
    return 'La orden de compra necesita plazo de pago'
  }

  return null
}

async function validateApprovalRules(
  fastify: Parameters<FastifyPluginAsync>[0],
  input: {
    opportunityId: string
    projectId?: string | null
    discountPercent?: number | string | Prisma.Decimal | null
    committedDeliveryDate?: Date | null
    requireConversionApproval?: boolean
  }
) {
  if (input.requireConversionApproval) {
    const approved = await hasConfirmedApproval(fastify, {
      opportunityId: input.opportunityId,
      type: MANAGER_APPROVAL_TYPES.conversion,
    })

    if (!approved) {
      return 'La conversión a proyecto requiere aprobación de Gerencia registrada como compromiso confirmado'
    }
  }

  const discountPercent = new Prisma.Decimal(input.discountPercent ?? 0)

  if (discountPercent.gt(0)) {
    const discountApproved =
      (await hasConfirmedApproval(fastify, {
        opportunityId: input.opportunityId,
        type: MANAGER_APPROVAL_TYPES.discount,
      })) ||
      (input.projectId
        ? await hasConfirmedApproval(fastify, {
            projectId: input.projectId,
            type: MANAGER_APPROVAL_TYPES.discount,
          })
        : false)

    if (!discountApproved) {
      return 'Todo descuento requiere aprobación de Gerencia registrada como compromiso confirmado'
    }
  }

  if (input.committedDeliveryDate) {
    const deliveryApproved =
      (await hasConfirmedApproval(fastify, {
        opportunityId: input.opportunityId,
        type: MANAGER_APPROVAL_TYPES.deliveryDate,
      })) ||
      (input.projectId
        ? await hasConfirmedApproval(fastify, {
            projectId: input.projectId,
            type: MANAGER_APPROVAL_TYPES.deliveryDate,
          })
        : false)

    if (!deliveryApproved) {
      return 'La fecha de entrega comprometida requiere aprobación de Gerencia registrada como compromiso confirmado'
    }
  }

  return null
}

async function validateClosingRules(
  fastify: Parameters<FastifyPluginAsync>[0],
  projectId: string,
  input: {
    status: ProjectStatus
    currency: Currency
    purchaseOrderNumber?: string | null
    purchaseOrderDate?: Date | null
    purchaseOrderPaymentTerm?: string | null
    invoiceNumber?: string | null
    invoiceDate?: Date | null
    collectedAt?: Date | null
    collectedAmount?: number | string | Prisma.Decimal | null
    collectionExchangeRate?: number | string | Prisma.Decimal | null
  }
) {
  if (input.status !== ProjectStatus.CERRADO_COBRADO) {
    return null
  }

  const purchaseOrderError = validatePurchaseOrderFields(input)

  if (purchaseOrderError) {
    return purchaseOrderError
  }

  if (!(await hasPurchaseOrderDocument(fastify, projectId))) {
    return 'Para cerrar/cobrar el proyecto se necesita adjuntar la orden de compra'
  }

  if (!normalizeOptionalText(input.invoiceNumber)) {
    return 'Para cerrar/cobrar el proyecto se necesita número de factura'
  }

  if (!input.invoiceDate) {
    return 'Para cerrar/cobrar el proyecto se necesita fecha de factura'
  }

  if (!input.collectedAt) {
    return 'Para cerrar/cobrar el proyecto se necesita fecha de cobro'
  }

  const collectedAmount =
    input.collectedAmount === null || input.collectedAmount === undefined
      ? null
      : new Prisma.Decimal(input.collectedAmount)

  if (!collectedAmount || collectedAmount.lte(0)) {
    return 'Para cerrar/cobrar el proyecto se necesita monto cobrado'
  }

  if (input.currency === Currency.ARS) {
    const exchangeRate =
      input.collectionExchangeRate === null || input.collectionExchangeRate === undefined
        ? null
        : new Prisma.Decimal(input.collectionExchangeRate)

    if (!exchangeRate || exchangeRate.lte(0)) {
      return 'Los proyectos en ARS necesitan tipo de cambio manual al momento del cobro'
    }
  }

  return null
}

async function createProjectConversionRequestNotifications(
  fastify: Parameters<FastifyPluginAsync>[0],
  input: {
    changeProposalId: string
    opportunityId: string
    requesterName: string
    opportunityTitle: string
    companyName: string
    branchId: string | null
  }
) {
  const [admins, branchManagers] = await Promise.all([
    fastify.prisma.user.findMany({
      where: { role: Role.ADMIN, isActive: true },
      select: { id: true },
    }),
    input.branchId
      ? fastify.prisma.user.findMany({
          where: { role: Role.BRANCH_MANAGER, branchId: input.branchId, isActive: true },
          select: { id: true },
        })
      : Promise.resolve([]),
  ])
  const recipients = Array.from(
    new Map([...branchManagers, ...admins].map((recipient) => [recipient.id, recipient])).values()
  )

  if (recipients.length === 0) {
    return
  }

  await fastify.prisma.notification.createMany({
    data: recipients.map((recipient) => ({
      type: PROJECT_CONVERSION_REQUEST_NOTIFICATION_TYPE,
      userId: recipient.id,
      changeProposalId: input.changeProposalId,
      opportunityId: input.opportunityId,
      severity: NotificationSeverity.WARNING,
      status: NotificationStatus.ACTIVE,
      title: 'Validar conversión a proyecto',
      message: `${input.requesterName} cargó una solicitud de conversión para "${input.opportunityTitle}" (${input.companyName}). Revisá la oportunidad, los datos del proyecto y la OC.`,
    })),
  })
}

async function getBranchManagerRecipients(
  fastify: Parameters<FastifyPluginAsync>[0],
  branchId: string | null
) {
  const branchManagers = branchId
    ? await fastify.prisma.user.findMany({
        where: { role: Role.BRANCH_MANAGER, branchId, isActive: true },
        select: { id: true },
      })
    : []

  if (branchManagers.length > 0) {
    return branchManagers.map((manager) => ({ userId: manager.id }))
  }

  const admins = await fastify.prisma.user.findMany({
    where: { role: Role.ADMIN, isActive: true },
    select: { id: true },
  })

  return admins.map((admin) => ({ userId: admin.id }))
}

async function createProjectClosureRequestNotifications(
  fastify: Parameters<FastifyPluginAsync>[0],
  input: {
    changeProposalId: string
    projectId: string
    branchId: string | null
    requesterName: string
    projectTitle: string
    companyName: string
  }
) {
  const recipients = await getBranchManagerRecipients(fastify, input.branchId)

  if (recipients.length === 0) {
    return
  }

  await fastify.prisma.notification.createMany({
    data: recipients.map((recipient) => ({
      type: PROJECT_CLOSURE_REQUEST_NOTIFICATION_TYPE,
      userId: recipient.userId,
      changeProposalId: input.changeProposalId,
      projectId: input.projectId,
      severity: NotificationSeverity.WARNING,
      status: NotificationStatus.ACTIVE,
      title: 'Validar cierre de proyecto',
      message: `${input.requesterName} solicitó el cierre de "${input.projectTitle}" (${input.companyName}). Revisá factura, entrega y cobro.`,
    })),
  })
}

async function resolveProjectClosureNotifications(
  fastify: Parameters<FastifyPluginAsync>[0],
  changeProposalId: string
) {
  const now = new Date()

  await fastify.prisma.notification.updateMany({
    where: {
      changeProposalId,
      type: PROJECT_CLOSURE_REQUEST_NOTIFICATION_TYPE,
      status: { not: NotificationStatus.RESOLVED },
    },
    data: {
      status: NotificationStatus.RESOLVED,
      readAt: now,
      resolvedAt: now,
    },
  })
}

async function createFidelizationNotification(
  fastify: Parameters<FastifyPluginAsync>[0],
  project: {
    id: string
    title: string
    company: { name: string }
    ownerUserId: string | null
  }
) {
  if (!project.ownerUserId) {
    return
  }

  const existing = await fastify.prisma.notification.findFirst({
    where: {
      type: PROJECT_FIDELIZATION_NOTIFICATION_TYPE,
      projectId: project.id,
      userId: project.ownerUserId,
      status: { not: NotificationStatus.RESOLVED },
    },
    select: { id: true },
  })

  if (existing) {
    return
  }

  const followUpDate = new Date()
  followUpDate.setUTCMonth(followUpDate.getUTCMonth() + 6)

  await fastify.prisma.notification.create({
    data: {
      type: PROJECT_FIDELIZATION_NOTIFICATION_TYPE,
      userId: project.ownerUserId,
      projectId: project.id,
      severity: NotificationSeverity.INFO,
      status: NotificationStatus.SNOOZED,
      dueAt: followUpDate,
      snoozedUntil: followUpDate,
      title: 'Seguimiento de fidelización',
      message: `${project.company.name}: contactar a 6 meses del cierre de "${project.title}".`,
    },
  })
}

async function saveProjectDocument(
  fastify: Parameters<FastifyPluginAsync>[0],
  input: {
    projectId: string
    uploadedByUserId: string
    documentType: ProjectDocumentType
    fileName: string
    mimeType: string
    buffer: Buffer
  }
) {
  const storage = getDefaultAttachmentStorage()
  const savedFile = await storage.save({
    projectId: input.projectId,
    fileName: input.fileName,
    buffer: input.buffer,
  })

  try {
    return await fastify.prisma.projectDocument.create({
      data: {
        projectId: input.projectId,
        uploadedByUserId: input.uploadedByUserId,
        documentType: input.documentType,
        storageProvider: savedFile.storageProvider,
        storageKey: savedFile.storageKey,
        fileName: input.fileName,
        mimeType: input.mimeType,
        sizeBytes: savedFile.sizeBytes,
      },
      include: {
        uploadedByUser: { select: { id: true, fullName: true, email: true } },
      },
    })
  } catch (error) {
    await storage.delete(savedFile.storageKey)
    throw error
  }
}

async function deleteStoredConversionRequestDocument(
  payload: z.infer<typeof projectConversionRequestPayloadSchema>
) {
  await getAttachmentStorage(payload.purchaseOrderDocument.storageProvider).delete(
    payload.purchaseOrderDocument.storageKey
  )
}

type ProjectPatchInput = z.infer<typeof projectPatchSchema>
type ProjectWithCollaborators = Prisma.ProjectGetPayload<{ include: { collaborators: true } }>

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

function projectSnapshot(project: ProjectWithCollaborators) {
  return {
    opportunityId: project.opportunityId,
    ownerUserId: project.ownerUserId,
    branchId: project.branchId,
    collaboratorUserIds: project.collaborators.map((collaborator) => collaborator.userId).sort(),
    title: project.title,
    status: project.status,
    currency: project.currency,
    amountNet: toNumberValue(project.amountNet),
    taxPercent: toNumberValue(project.taxPercent),
    discountPercent: toNumberValue(project.discountPercent),
    purchaseOrderNumber: project.purchaseOrderNumber,
    purchaseOrderDate: toIsoDate(project.purchaseOrderDate),
    purchaseOrderPaymentTerm: project.purchaseOrderPaymentTerm,
    invoiceNumber: project.invoiceNumber,
    invoiceDate: toIsoDate(project.invoiceDate),
    invoiceDueDate: toIsoDate(project.invoiceDueDate),
    billingNotes: project.billingNotes,
    collectedAmount: toNumberValue(project.collectedAmount),
    collectionExchangeRate: toNumberValue(project.collectionExchangeRate),
    expectedDeliveryDate: toIsoDate(project.expectedDeliveryDate),
    committedDeliveryDate: toIsoDate(project.committedDeliveryDate),
    startedAt: toIsoDate(project.startedAt),
    deliveredAt: toIsoDate(project.deliveredAt),
    finalizedAt: toIsoDate(project.finalizedAt),
    collectedAt: toIsoDate(project.collectedAt),
    closedAt: toIsoDate(project.closedAt),
    notes: project.notes,
  }
}

async function buildProjectPatchPlan(
  fastify: Parameters<FastifyPluginAsync>[0],
  existingProject: ProjectWithCollaborators,
  input: ProjectPatchInput
) {
  const nextOwnerUserId =
    input.ownerUserId !== undefined ? input.ownerUserId ?? null : existingProject.ownerUserId
  const nextBranchId =
    input.branchId !== undefined ? input.branchId ?? null : existingProject.branchId

  if (nextOwnerUserId) {
    const owner = await ensureActiveUser(fastify, nextOwnerUserId)

    if (!owner) {
      return { ok: false as const, statusCode: 400, message: 'Responsable inválido' }
    }
  }

  if (nextBranchId) {
    const branch = await ensureActiveBranch(fastify, nextBranchId)

    if (!branch) {
      return { ok: false as const, statusCode: 400, message: 'Sucursal inválida' }
    }
  }

  const collaboratorUserIds =
    input.collaboratorUserIds !== undefined
      ? normalizeCollaboratorUserIds(input.collaboratorUserIds, nextOwnerUserId)
      : null

  if (collaboratorUserIds && !(await assertAssignableUsers(fastify, collaboratorUserIds))) {
    return { ok: false as const, statusCode: 400, message: 'Uno o más colaboradores no son válidos' }
  }

  const amountNet = input.amountNet ?? existingProject.amountNet
  const taxPercent =
    input.taxPercent !== undefined ? input.taxPercent : existingProject.taxPercent
  const amounts = buildTaxAmounts(amountNet, taxPercent)
  const nextStatus = input.status ?? existingProject.status

  if (input.status === ProjectStatus.CERRADO_COBRADO) {
    return {
      ok: false as const,
      statusCode: 409,
      message:
        'El cierre/cobro se aprueba desde el checklist de cierre y la validación del Gerente de sucursal.',
    }
  }

  if (input.status === ProjectStatus.FINALIZADO) {
    return {
      ok: false as const,
      statusCode: 409,
      message:
        'El estado Finalizado se asigna automáticamente cuando Gerencia de sucursal aprueba el cierre del proyecto.',
    }
  }

  const nextCurrency = input.currency ?? existingProject.currency
  const nextDiscountPercent =
    input.discountPercent !== undefined ? input.discountPercent : existingProject.discountPercent
  const nextPurchaseOrderNumber =
    input.purchaseOrderNumber !== undefined
      ? input.purchaseOrderNumber
      : existingProject.purchaseOrderNumber
  const nextPurchaseOrderDate =
    input.purchaseOrderDate !== undefined ? input.purchaseOrderDate : existingProject.purchaseOrderDate
  const nextPurchaseOrderPaymentTerm =
    input.purchaseOrderPaymentTerm !== undefined
      ? input.purchaseOrderPaymentTerm
      : existingProject.purchaseOrderPaymentTerm
  const nextInvoiceNumber =
    input.invoiceNumber !== undefined ? input.invoiceNumber : existingProject.invoiceNumber
  const nextInvoiceDate =
    input.invoiceDate !== undefined ? input.invoiceDate : existingProject.invoiceDate
  const nextCollectedAt =
    input.collectedAt !== undefined ? input.collectedAt : existingProject.collectedAt
  const nextCollectedAmount =
    input.collectedAmount !== undefined ? input.collectedAmount : existingProject.collectedAmount
  const nextCollectionExchangeRate =
    input.collectionExchangeRate !== undefined
      ? input.collectionExchangeRate
      : existingProject.collectionExchangeRate
  const nextCommittedDeliveryDate =
    input.committedDeliveryDate !== undefined
      ? input.committedDeliveryDate
      : existingProject.committedDeliveryDate

  const approvalError = await validateApprovalRules(fastify, {
    opportunityId: existingProject.opportunityId,
    projectId: existingProject.id,
    discountPercent: nextDiscountPercent,
    committedDeliveryDate: nextCommittedDeliveryDate,
  })

  if (approvalError) {
    return { ok: false as const, statusCode: 409, message: approvalError }
  }

  const closingError = await validateClosingRules(fastify, existingProject.id, {
    status: nextStatus,
    currency: nextCurrency,
    purchaseOrderNumber: nextPurchaseOrderNumber,
    purchaseOrderDate: nextPurchaseOrderDate,
    purchaseOrderPaymentTerm: nextPurchaseOrderPaymentTerm,
    invoiceNumber: nextInvoiceNumber,
    invoiceDate: nextInvoiceDate,
    collectedAt: nextCollectedAt,
    collectedAmount: nextCollectedAmount,
    collectionExchangeRate: nextCollectionExchangeRate,
  })

  if (closingError) {
    return { ok: false as const, statusCode: 400, message: closingError }
  }

  const data: Prisma.ProjectUncheckedUpdateInput = {
    ...(input.ownerUserId !== undefined ? { ownerUserId: nextOwnerUserId } : {}),
    ...(input.branchId !== undefined ? { branchId: nextBranchId } : {}),
    ...(input.title ? { title: normalizeRequiredText(input.title) } : {}),
    ...(input.status ? { status: input.status } : {}),
    ...(input.currency ? { currency: input.currency } : {}),
    ...(input.amountNet !== undefined || input.taxPercent !== undefined ? amounts : {}),
    ...(input.discountPercent !== undefined ? { discountPercent: input.discountPercent } : {}),
    ...(input.purchaseOrderNumber !== undefined
      ? { purchaseOrderNumber: normalizeOptionalText(input.purchaseOrderNumber) }
      : {}),
    ...(input.purchaseOrderDate !== undefined ? { purchaseOrderDate: input.purchaseOrderDate } : {}),
    ...(input.purchaseOrderPaymentTerm !== undefined
      ? { purchaseOrderPaymentTerm: normalizeOptionalText(input.purchaseOrderPaymentTerm) }
      : {}),
    ...(input.invoiceNumber !== undefined
      ? { invoiceNumber: normalizeOptionalText(input.invoiceNumber) }
      : {}),
    ...(input.invoiceDate !== undefined ? { invoiceDate: input.invoiceDate } : {}),
    ...(input.invoiceDueDate !== undefined ? { invoiceDueDate: input.invoiceDueDate } : {}),
    ...(input.billingNotes !== undefined
      ? { billingNotes: normalizeOptionalText(input.billingNotes) }
      : {}),
    ...(input.collectedAmount !== undefined ? { collectedAmount: input.collectedAmount } : {}),
    ...(input.collectionExchangeRate !== undefined
      ? { collectionExchangeRate: input.collectionExchangeRate }
      : {}),
    ...(input.expectedDeliveryDate !== undefined
      ? { expectedDeliveryDate: input.expectedDeliveryDate }
      : {}),
    ...(input.committedDeliveryDate !== undefined
      ? { committedDeliveryDate: input.committedDeliveryDate }
      : {}),
    ...(input.startedAt ? { startedAt: input.startedAt } : {}),
    ...(input.deliveredAt !== undefined ? { deliveredAt: input.deliveredAt } : {}),
    ...(input.finalizedAt !== undefined ? { finalizedAt: input.finalizedAt } : {}),
    ...(input.collectedAt !== undefined ? { collectedAt: input.collectedAt } : {}),
    ...(input.closedAt !== undefined ? { closedAt: input.closedAt } : {}),
    ...(input.notes !== undefined ? { notes: normalizeOptionalText(input.notes) } : {}),
  }

  return { ok: true as const, data, collaboratorUserIds }
}

async function applyProjectPatchPlan(
  fastify: Parameters<FastifyPluginAsync>[0],
  projectId: string,
  plan: Extract<Awaited<ReturnType<typeof buildProjectPatchPlan>>, { ok: true }>
) {
  const project = await fastify.prisma.project.update({
    where: { id: projectId },
    data: plan.data,
    include: projectInclude(),
  })

  if (plan.collaboratorUserIds) {
    await fastify.prisma.$transaction([
      fastify.prisma.projectCollaborator.deleteMany({
        where: { projectId: project.id },
      }),
      fastify.prisma.projectCollaborator.createMany({
        data: plan.collaboratorUserIds.map((userId) => ({ projectId: project.id, userId })),
        skipDuplicates: true,
      }),
    ])
  }

  return fastify.prisma.project.findUniqueOrThrow({
    where: { id: project.id },
    include: projectInclude(),
  })
}

function mergeProjectSnapshot(
  beforePayload: ReturnType<typeof projectSnapshot>,
  input: ProjectPatchInput,
  plan: Extract<Awaited<ReturnType<typeof buildProjectPatchPlan>>, { ok: true }>
) {
  return {
    ...beforePayload,
    ...(input.title !== undefined ? { title: normalizeRequiredText(input.title) } : {}),
    ...(input.branchId !== undefined ? { branchId: input.branchId ?? null } : {}),
    ...(input.status !== undefined ? { status: input.status } : {}),
    ...(input.currency !== undefined ? { currency: input.currency } : {}),
    ...(input.amountNet !== undefined ? { amountNet: toNumberValue(input.amountNet) } : {}),
    ...(input.taxPercent !== undefined ? { taxPercent: toNumberValue(input.taxPercent) } : {}),
    ...(input.discountPercent !== undefined
      ? { discountPercent: toNumberValue(input.discountPercent) }
      : {}),
    ...(input.purchaseOrderNumber !== undefined
      ? { purchaseOrderNumber: normalizeOptionalText(input.purchaseOrderNumber) }
      : {}),
    ...(input.purchaseOrderDate !== undefined
      ? { purchaseOrderDate: toIsoDate(input.purchaseOrderDate) }
      : {}),
    ...(input.purchaseOrderPaymentTerm !== undefined
      ? { purchaseOrderPaymentTerm: normalizeOptionalText(input.purchaseOrderPaymentTerm) }
      : {}),
    ...(input.invoiceNumber !== undefined
      ? { invoiceNumber: normalizeOptionalText(input.invoiceNumber) }
      : {}),
    ...(input.invoiceDate !== undefined ? { invoiceDate: toIsoDate(input.invoiceDate) } : {}),
    ...(input.invoiceDueDate !== undefined ? { invoiceDueDate: toIsoDate(input.invoiceDueDate) } : {}),
    ...(input.billingNotes !== undefined
      ? { billingNotes: normalizeOptionalText(input.billingNotes) }
      : {}),
    ...(input.collectedAmount !== undefined
      ? { collectedAmount: toNumberValue(input.collectedAmount) }
      : {}),
    ...(input.collectionExchangeRate !== undefined
      ? { collectionExchangeRate: toNumberValue(input.collectionExchangeRate) }
      : {}),
    ...(input.expectedDeliveryDate !== undefined
      ? { expectedDeliveryDate: toIsoDate(input.expectedDeliveryDate) }
      : {}),
    ...(input.committedDeliveryDate !== undefined
      ? { committedDeliveryDate: toIsoDate(input.committedDeliveryDate) }
      : {}),
    ...(input.startedAt !== undefined ? { startedAt: toIsoDate(input.startedAt) } : {}),
    ...(input.deliveredAt !== undefined ? { deliveredAt: toIsoDate(input.deliveredAt) } : {}),
    ...(input.finalizedAt !== undefined ? { finalizedAt: toIsoDate(input.finalizedAt) } : {}),
    ...(input.collectedAt !== undefined ? { collectedAt: toIsoDate(input.collectedAt) } : {}),
    ...(input.closedAt !== undefined ? { closedAt: toIsoDate(input.closedAt) } : {}),
    ...(input.notes !== undefined ? { notes: normalizeOptionalText(input.notes) } : {}),
    ...(plan.collaboratorUserIds
      ? { collaboratorUserIds: [...plan.collaboratorUserIds].sort() }
      : {}),
  }
}

export const projectRoutes: FastifyPluginAsync = async (fastify) => {
  fastify.get(
    '/projects',
    {
      preHandler: fastify.authorize([Role.ADMIN, Role.USER, Role.BRANCH_MANAGER, Role.READ_ONLY]),
    },
    async (request, reply) => {
      const parsed = projectQuerySchema.safeParse(request.query)

      if (!parsed.success) {
        return reply.code(400).send({
          message: 'Query inválida',
          issues: parsed.error.flatten(),
        })
      }

      const { q, companyId, opportunityId, ownerUserId, status, currency } = parsed.data
      const filters: Prisma.ProjectWhereInput[] = [projectAccessWhere(request.authUser)]

      if (companyId) {
        filters.push({ companyId })
      }

      if (opportunityId) {
        filters.push({ opportunityId })
      }

      if (ownerUserId) {
        filters.push({ ownerUserId })
      }

      if (status) {
        filters.push({ status })
      }

      if (currency) {
        filters.push({ currency })
      }

      if (q) {
        filters.push({
          OR: [
            { title: { contains: q, mode: 'insensitive' } },
            { purchaseOrderNumber: { contains: q, mode: 'insensitive' } },
            { invoiceNumber: { contains: q, mode: 'insensitive' } },
            { billingNotes: { contains: q, mode: 'insensitive' } },
            { notes: { contains: q, mode: 'insensitive' } },
            { company: { name: { contains: q, mode: 'insensitive' } } },
            { opportunity: { title: { contains: q, mode: 'insensitive' } } },
          ],
        })
      }

      const projects = await fastify.prisma.project.findMany({
        where: {
          AND: filters,
        },
        orderBy: [{ updatedAt: 'desc' }, { title: 'asc' }],
        include: projectInclude(),
      })

      return { projects }
    }
  )

  fastify.get(
    '/projects/:id',
    {
      preHandler: fastify.authorize([Role.ADMIN, Role.USER, Role.BRANCH_MANAGER, Role.READ_ONLY]),
    },
    async (request, reply) => {
      const params = z.object({ id: z.string().min(1) }).safeParse(request.params)

      if (!params.success) {
        return reply.code(400).send({ message: 'Id inválido' })
      }

      const project = await fastify.prisma.project.findUnique({
        where: { id: params.data.id },
        include: {
          ...projectInclude(),
          activities: {
            orderBy: { happenedAt: 'desc' },
            take: 25,
            include: {
              attachments: {
                orderBy: { createdAt: 'desc' },
                include: {
                  uploadedByUser: { select: { id: true, fullName: true, email: true } },
                },
              },
            },
          },
          internalTasks: {
            orderBy: [{ neededBy: 'asc' }, { updatedAt: 'desc' }],
            take: 25,
          },
          commitments: {
            orderBy: [{ dueDate: 'asc' }, { updatedAt: 'desc' }],
            take: 25,
          },
          documents: {
            orderBy: { createdAt: 'desc' },
            include: {
              uploadedByUser: { select: { id: true, fullName: true, email: true } },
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
        },
      })

      if (!project) {
        return reply.code(404).send({ message: 'Proyecto no encontrado' })
      }

      if (!canViewProject(request.authUser, project)) {
        return reply.code(403).send({
          message:
            'No tenés permisos para ver este proyecto. El responsable puede agregarte como colaborador.',
        })
      }

      return { project }
    }
  )

  fastify.post(
    '/projects',
    {
      preHandler: fastify.authorize(mutationRoles),
    },
    async (request, reply) => {
      const parsed = projectBodySchema.safeParse(request.body)

      if (!parsed.success) {
        return reply.code(400).send({
          message: 'Payload inválido',
          issues: parsed.error.flatten(),
        })
      }

      const opportunity = await fastify.prisma.opportunity.findUnique({
        where: { id: parsed.data.opportunityId },
        include: { project: true },
      })

      if (!opportunity) {
        return reply.code(404).send({ message: 'Oportunidad no encontrada' })
      }

      if (opportunity.project) {
        return reply.code(409).send({ message: 'La oportunidad ya tiene un proyecto asociado' })
      }

      if (!canManageOwnedResource(request.authUser, opportunity)) {
        return reply.code(403).send({
          message:
            'Solo el responsable principal o un administrador puede convertir esta oportunidad en proyecto.',
        })
      }

      if (parsed.data.status === ProjectStatus.CERRADO_COBRADO) {
        return reply.code(400).send({
          message: 'Creá el proyecto activo, adjuntá la orden de compra y luego cerralo/cobralo',
        })
      }

      const purchaseOrderError = validatePurchaseOrderFields(parsed.data)

      if (purchaseOrderError) {
        return reply.code(400).send({ message: purchaseOrderError })
      }

      const fixedOwnerUserId = opportunity.ownerUserId ?? request.authUser.sub

      if (fixedOwnerUserId) {
        const owner = await ensureActiveUser(fastify, fixedOwnerUserId)

        if (!owner) {
          return reply.code(400).send({ message: 'Responsable inválido' })
        }
      }

      const collaboratorUserIds = normalizeCollaboratorUserIds(
        parsed.data.collaboratorUserIds,
        fixedOwnerUserId
      )

      if (!(await assertAssignableUsers(fastify, collaboratorUserIds))) {
        return reply.code(400).send({ message: 'Uno o más colaboradores no son válidos' })
      }

      const branchResolution = await resolveProjectBranchId(fastify, {
        requestedBranchId: parsed.data.branchId,
        opportunityBranchId: opportunity.branchId,
        ownerUserId: fixedOwnerUserId,
        fallbackBranchId: request.authUser.branchId,
      })

      if (!branchResolution.ok) {
        return reply.code(400).send({ message: branchResolution.message })
      }

      const approvalError = await validateApprovalRules(fastify, {
        opportunityId: opportunity.id,
        discountPercent: parsed.data.discountPercent,
        committedDeliveryDate: parsed.data.committedDeliveryDate,
        requireConversionApproval: true,
      })

      if (approvalError) {
        return reply.code(409).send({ message: approvalError })
      }

      const data = buildProjectData({ ...parsed.data, ownerUserId: fixedOwnerUserId, branchId: branchResolution.branchId }, {
        opportunityId: opportunity.id,
        companyId: opportunity.companyId,
        title: parsed.data.title ?? opportunity.title,
        ownerUserId: fixedOwnerUserId,
        branchId: branchResolution.branchId,
        currency: parsed.data.currency ?? opportunity.currency,
        amountNet: parsed.data.amountNet,
      })

      const project = await fastify.prisma.project.create({
        data: {
          ...data,
          collaborators: {
            create: collaboratorUserIds.map((userId) => ({ userId })),
          },
        },
        include: projectInclude(),
      })

      await writeAuditLog(fastify, request.authUser.sub, 'project', project.id, 'CREATE', data)

      return reply.code(201).send({ project })
    }
  )

  fastify.post(
    '/projects/:id/purchase-order',
    {
      preHandler: fastify.authorize(mutationRoles),
    },
    async (request, reply) => {
      const params = projectParamsSchema.safeParse(request.params)

      if (!params.success) {
        return reply.code(400).send({ message: 'Id inválido' })
      }

      if (!request.isMultipart()) {
        return reply
          .code(400)
          .send({ message: 'La orden de compra debe enviarse como multipart/form-data' })
      }

      const project = await fastify.prisma.project.findUnique({
        where: { id: params.data.id },
        select: { id: true, title: true, ownerUserId: true },
      })

      if (!project) {
        return reply.code(404).send({ message: 'Proyecto no encontrado' })
      }

      if (!canManageOwnedResource(request.authUser, project)) {
        return reply.code(403).send({
          message:
            'Solo el responsable principal o un administrador puede adjuntar la orden de compra.',
        })
      }

      const file = await request.file()

      if (!file) {
        return reply.code(400).send({ message: 'Adjuntá el archivo de la orden de compra' })
      }

      const buffer = await file.toBuffer()
      const storage = getDefaultAttachmentStorage()
      let savedFile

      try {
        savedFile = await storage.save({
          projectId: project.id,
          fileName: file.filename,
          buffer,
        })
      } catch (error) {
        if (error instanceof UnsupportedAttachmentStorageError) {
          return reply.code(409).send({
            message: 'Proveedor de adjuntos no configurado',
            provider: storage.provider,
          })
        }

        throw error
      }

      try {
        const document = await fastify.prisma.projectDocument.create({
          data: {
            projectId: project.id,
            uploadedByUserId: request.authUser.sub,
            documentType: ProjectDocumentType.PURCHASE_ORDER,
            storageProvider: savedFile.storageProvider,
            storageKey: savedFile.storageKey,
            fileName: file.filename,
            mimeType: file.mimetype,
            sizeBytes: savedFile.sizeBytes,
          },
          include: {
            uploadedByUser: { select: { id: true, fullName: true, email: true } },
          },
        })

        await writeAuditLog(
          fastify,
          request.authUser.sub,
          'project-document',
          document.id,
          'CREATE_PURCHASE_ORDER',
          { projectId: project.id, fileName: document.fileName, sizeBytes: document.sizeBytes }
        )

        return reply.code(201).send({ document })
      } catch (error) {
        await storage.delete(savedFile.storageKey)
        throw error
      }
    }
  )

  fastify.post(
    '/projects/:id/invoice',
    {
      preHandler: fastify.authorize(mutationRoles),
    },
    async (request, reply) => {
      const params = projectParamsSchema.safeParse(request.params)

      if (!params.success) {
        return reply.code(400).send({ message: 'Id inválido' })
      }

      if (!request.isMultipart()) {
        return reply.code(400).send({ message: 'La factura debe enviarse como multipart/form-data' })
      }

      const project = await fastify.prisma.project.findUnique({
        where: { id: params.data.id },
        select: { id: true, title: true, ownerUserId: true },
      })

      if (!project) {
        return reply.code(404).send({ message: 'Proyecto no encontrado' })
      }

      if (!canManageOwnedResource(request.authUser, project)) {
        return reply.code(403).send({
          message: 'Solo el responsable principal o un administrador puede cargar la factura.',
        })
      }

      const fields: Record<string, string> = {}
      let invoiceFile: { filename: string; mimetype: string; buffer: Buffer } | null = null

      for await (const part of request.parts()) {
        if (part.type === 'file') {
          if (['file', 'invoiceFile'].includes(part.fieldname)) {
            if (invoiceFile) {
              return reply.code(400).send({ message: 'Adjuntá una sola factura' })
            }

            invoiceFile = {
              filename: part.filename,
              mimetype: part.mimetype,
              buffer: await part.toBuffer(),
            }
          } else {
            await part.toBuffer()
          }
          continue
        }

        fields[part.fieldname] = String(part.value ?? '')
      }

      const parsed = invoiceUploadSchema.safeParse(fields)

      if (!parsed.success) {
        return reply.code(400).send({
          message: 'Datos de factura inválidos',
          issues: parsed.error.flatten(),
        })
      }

      if (!invoiceFile) {
        return reply.code(400).send({ message: 'Adjuntá el archivo de la factura' })
      }

      try {
        const document = await saveProjectDocument(fastify, {
          projectId: project.id,
          uploadedByUserId: request.authUser.sub,
          documentType: ProjectDocumentType.INVOICE,
          fileName: invoiceFile.filename,
          mimeType: invoiceFile.mimetype,
          buffer: invoiceFile.buffer,
        })

        const updatedProject = await fastify.prisma.project.update({
          where: { id: project.id },
          data: {
            invoiceNumber: normalizeRequiredText(parsed.data.invoiceNumber),
            invoiceDate: parsed.data.invoiceDate,
            invoiceDueDate: parsed.data.invoiceDueDate,
            billingNotes: normalizeOptionalText(parsed.data.billingNotes),
          },
          include: projectInclude(),
        })

        await writeAuditLog(
          fastify,
          request.authUser.sub,
          'project-document',
          document.id,
          'CREATE_INVOICE',
          { projectId: project.id, fileName: document.fileName, sizeBytes: document.sizeBytes }
        )

        return reply.code(201).send({ document, project: updatedProject })
      } catch (error) {
        if (error instanceof UnsupportedAttachmentStorageError) {
          return reply.code(409).send({
            message: 'Proveedor de adjuntos no configurado',
            provider: getDefaultAttachmentStorage().provider,
          })
        }

        throw error
      }
    }
  )

  fastify.post(
    '/projects/:id/delivery-notes',
    {
      preHandler: fastify.authorize(mutationRoles),
    },
    async (request, reply) => {
      const params = projectParamsSchema.safeParse(request.params)

      if (!params.success) {
        return reply.code(400).send({ message: 'Id inválido' })
      }

      if (!request.isMultipart()) {
        return reply.code(400).send({ message: 'Los remitos deben enviarse como multipart/form-data' })
      }

      const project = await fastify.prisma.project.findUnique({
        where: { id: params.data.id },
        select: { id: true, title: true, ownerUserId: true },
      })

      if (!project) {
        return reply.code(404).send({ message: 'Proyecto no encontrado' })
      }

      if (!canManageOwnedResource(request.authUser, project)) {
        return reply.code(403).send({
          message: 'Solo el responsable principal o un administrador puede registrar entrega.',
        })
      }

      const fields: Record<string, string> = {}
      const files: Array<{ filename: string; mimetype: string; buffer: Buffer }> = []

      for await (const part of request.parts()) {
        if (part.type === 'file') {
          if (['file', 'files', 'deliveryNoteFiles'].includes(part.fieldname)) {
            files.push({
              filename: part.filename,
              mimetype: part.mimetype,
              buffer: await part.toBuffer(),
            })
          } else {
            await part.toBuffer()
          }
          continue
        }

        fields[part.fieldname] = String(part.value ?? '')
      }

      const parsed = deliveryUploadSchema.safeParse(fields)

      if (!parsed.success) {
        return reply.code(400).send({
          message: 'Datos de entrega inválidos',
          issues: parsed.error.flatten(),
        })
      }

      try {
        const documents = []

        for (const file of files) {
          const document = await saveProjectDocument(fastify, {
            projectId: project.id,
            uploadedByUserId: request.authUser.sub,
            documentType: ProjectDocumentType.DELIVERY_NOTE,
            fileName: file.filename,
            mimeType: file.mimetype,
            buffer: file.buffer,
          })
          documents.push(document)
        }

        const deliveredAt = parsed.data.deliveredAt ?? new Date()
        const updatedProject = await fastify.prisma.project.update({
          where: { id: project.id },
          data: {
            deliveredAt,
            finalizedAt: deliveredAt,
            status: ProjectStatus.FINALIZADO,
          },
          include: projectInclude(),
        })

        await writeAuditLog(
          fastify,
          request.authUser.sub,
          'project',
          project.id,
          'MARK_DELIVERED',
          { deliveredAt, deliveryNoteCount: documents.length }
        )

        return reply.code(201).send({ documents, project: updatedProject })
      } catch (error) {
        if (error instanceof UnsupportedAttachmentStorageError) {
          return reply.code(409).send({
            message: 'Proveedor de adjuntos no configurado',
            provider: getDefaultAttachmentStorage().provider,
          })
        }

        throw error
      }
    }
  )

  fastify.get(
    '/projects/:id/documents/:documentId/download',
    {
      preHandler: fastify.authorize([Role.ADMIN, Role.USER, Role.BRANCH_MANAGER, Role.READ_ONLY]),
    },
    async (request, reply) => {
      const params = documentParamsSchema.safeParse(request.params)

      if (!params.success) {
        return reply.code(400).send({ message: 'Id inválido' })
      }

      const document = await fastify.prisma.projectDocument.findFirst({
        where: {
          id: params.data.documentId,
          projectId: params.data.id,
        },
        include: {
          project: {
            select: {
              ownerUserId: true,
              branchId: true,
              collaborators: { select: { userId: true } },
            },
          },
        },
      })

      if (!document) {
        return reply.code(404).send({ message: 'Documento no encontrado' })
      }

      if (!canViewProject(request.authUser, document.project)) {
        return reply.code(403).send({ message: 'Sin permisos para descargar este documento' })
      }

      let download

      try {
        download = await getAttachmentStorage(document.storageProvider).open(document.storageKey)
      } catch (error) {
        if (error instanceof UnsupportedAttachmentStorageError) {
          return reply.code(409).send({ message: 'Proveedor de adjuntos no configurado' })
        }

        throw error
      }

      if (!download) {
        return reply.code(404).send({ message: 'Archivo local no encontrado' })
      }

      const safeFileName = sanitizeAttachmentFileName(document.fileName)

      return reply
        .type(document.mimeType)
        .header('Content-Length', download.sizeBytes)
        .header(
          'Content-Disposition',
          `attachment; filename="${safeFileName}"; filename*=UTF-8''${encodeURIComponent(document.fileName)}`
        )
        .send(download.stream)
    }
  )

  fastify.delete(
    '/projects/:id/documents/:documentId',
    {
      preHandler: fastify.authorize(mutationRoles),
    },
    async (request, reply) => {
      const params = documentParamsSchema.safeParse(request.params)

      if (!params.success) {
        return reply.code(400).send({ message: 'Id inválido' })
      }

      const document = await fastify.prisma.projectDocument.findFirst({
        where: {
          id: params.data.documentId,
          projectId: params.data.id,
        },
        include: {
          project: { select: { ownerUserId: true } },
        },
      })

      if (!document) {
        return reply.code(404).send({ message: 'Documento no encontrado' })
      }

      if (!canManageOwnedResource(request.authUser, document.project)) {
        return reply.code(403).send({
          message:
            'Solo el responsable principal o un administrador puede eliminar documentos del proyecto.',
        })
      }

      let storage

      try {
        storage = getAttachmentStorage(document.storageProvider)
      } catch (error) {
        if (error instanceof UnsupportedAttachmentStorageError) {
          return reply.code(409).send({ message: 'Proveedor de adjuntos no configurado' })
        }

        throw error
      }

      await fastify.prisma.projectDocument.delete({ where: { id: document.id } })
      await storage.delete(document.storageKey)

      await writeAuditLog(
        fastify,
        request.authUser.sub,
        'project-document',
        document.id,
        'DELETE',
        { projectId: document.projectId, fileName: document.fileName }
      )

      return reply.code(204).send()
    }
  )

  fastify.post(
    '/opportunities/:id/project-conversion-requests',
    {
      preHandler: fastify.authorize(mutationRoles),
    },
    async (request, reply) => {
      const params = projectParamsSchema.safeParse(request.params)

      if (!params.success) {
        return reply.code(400).send({ message: 'Id inválido' })
      }

      if (!request.isMultipart()) {
        return reply.code(400).send({
          message: 'La solicitud de conversión debe enviarse como multipart/form-data',
        })
      }

      const fields: Record<string, string> = {}
      let purchaseOrderFile:
        | { filename: string; mimetype: string; buffer: Buffer }
        | null = null

      for await (const part of request.parts()) {
        if (part.type === 'file') {
          if (part.fieldname === 'purchaseOrderFile') {
            if (purchaseOrderFile) {
              return reply.code(400).send({ message: 'Adjuntá una sola orden de compra' })
            }

            purchaseOrderFile = {
              filename: part.filename,
              mimetype: part.mimetype,
              buffer: await part.toBuffer(),
            }
          } else {
            await part.toBuffer()
          }
          continue
        }

        fields[part.fieldname] = String(part.value ?? '')
      }

      if (!purchaseOrderFile) {
        return reply.code(400).send({ message: 'Adjuntá el archivo de la orden de compra' })
      }

      const parsed = convertOpportunitySchema.safeParse(fields)

      if (!parsed.success) {
        return reply.code(400).send({
          message: 'Payload inválido',
          issues: parsed.error.flatten(),
        })
      }

      const opportunity = await fastify.prisma.opportunity.findUnique({
        where: { id: params.data.id },
        include: {
          company: { select: { id: true, name: true } },
          project: true,
          contacts: true,
          collaborators: true,
          ownerUser: { select: { id: true, fullName: true, email: true } },
        },
      })

      if (!opportunity) {
        return reply.code(404).send({ message: 'Oportunidad no encontrada' })
      }

      if (opportunity.project) {
        return reply.code(409).send({ message: 'La oportunidad ya fue convertida a proyecto' })
      }

      if (!canManageOwnedResource(request.authUser, opportunity)) {
        return reply.code(403).send({
          message:
            'Solo el responsable principal o un administrador puede solicitar la conversión de esta oportunidad.',
        })
      }

      if (parsed.data.status === ProjectStatus.CERRADO_COBRADO) {
        return reply.code(400).send({
          message:
            'La conversión se solicita como proyecto activo. Luego se completa entrega, factura y cobro.',
        })
      }

      const purchaseOrderError = validatePurchaseOrderFields(parsed.data)

      if (purchaseOrderError) {
        return reply.code(400).send({ message: purchaseOrderError })
      }

      if (!opportunity.contactId && opportunity.contacts.length === 0) {
        return reply
          .code(400)
          .send({ message: 'La oportunidad necesita al menos un contacto antes de convertirse' })
      }

      const pendingRequest = await fastify.prisma.changeProposal.findFirst({
        where: {
          opportunityId: opportunity.id,
          entityType: ChangeProposalEntityType.PROJECT,
          status: ChangeProposalStatus.PENDIENTE,
        },
        select: { id: true },
      })

      if (pendingRequest) {
        return reply.code(409).send({
          message:
            'Ya existe una solicitud de conversión pendiente para esta oportunidad. Esperá la revisión de Administración o rechazala antes de cargar otra.',
        })
      }

      const fixedOwnerUserId = opportunity.ownerUserId ?? request.authUser.sub

      if (fixedOwnerUserId) {
        const owner = await ensureActiveUser(fastify, fixedOwnerUserId)

        if (!owner) {
          return reply.code(400).send({ message: 'Responsable inválido' })
        }
      }

      const collaboratorUserIds = normalizeCollaboratorUserIds(
        parsed.data.collaboratorUserIds ??
          opportunity.collaborators.map((collaborator) => collaborator.userId),
        fixedOwnerUserId
      )

      if (!(await assertAssignableUsers(fastify, collaboratorUserIds))) {
        return reply.code(400).send({ message: 'Uno o más colaboradores no son válidos' })
      }

      const branchResolution = await resolveProjectBranchId(fastify, {
        requestedBranchId: parsed.data.branchId,
        opportunityBranchId: opportunity.branchId,
        ownerUserId: fixedOwnerUserId,
        fallbackBranchId: request.authUser.branchId,
      })

      if (!branchResolution.ok) {
        return reply.code(400).send({ message: branchResolution.message })
      }

      const storage = getDefaultAttachmentStorage()
      let savedFile: {
        storageProvider: AttachmentStorageProvider
        storageKey: string
        sizeBytes: number
      } | null = null

      try {
        savedFile = await storage.save({
          conversionRequestId: randomUUID(),
          fileName: purchaseOrderFile.filename,
          buffer: purchaseOrderFile.buffer,
        })
      } catch (error) {
        if (error instanceof UnsupportedAttachmentStorageError) {
          return reply.code(409).send({
            message: 'Proveedor de adjuntos no configurado',
            provider: storage.provider,
          })
        }

        throw error
      }

      const projectPayload = {
        ...parsed.data,
        title: parsed.data.title ?? opportunity.title,
        amountNet: parsed.data.amountNet ?? Number(opportunity.potentialValue),
        currency: parsed.data.currency ?? opportunity.currency,
        ownerUserId: fixedOwnerUserId,
        branchId: branchResolution.branchId,
        collaboratorUserIds,
      }
      const purchaseOrderDocument = {
        storageProvider: savedFile.storageProvider,
        storageKey: savedFile.storageKey,
        fileName: purchaseOrderFile.filename,
        mimeType: purchaseOrderFile.mimetype,
        sizeBytes: savedFile.sizeBytes,
      }
      const beforePayload = {
        requestType: 'PROJECT_CONVERSION',
        opportunity: {
          id: opportunity.id,
          title: opportunity.title,
          stage: opportunity.stage,
          companyId: opportunity.companyId,
          companyName: opportunity.company.name,
          project: null,
        },
      }
      const afterPayload = {
        requestType: 'PROJECT_CONVERSION',
        project: projectPayload,
        purchaseOrderDocument,
      }
      const diffPayload = {
        changes: [
          { field: 'project', before: null, after: projectPayload },
          { field: 'purchaseOrderDocument', before: null, after: purchaseOrderDocument },
        ],
      }

      try {
        const requester = await fastify.prisma.user.findUnique({
          where: { id: request.authUser.sub },
          select: { fullName: true },
        })
        const [firstBranchManager, firstAdmin] = await Promise.all([
          branchResolution.branchId
            ? fastify.prisma.user.findFirst({
                where: {
                  role: Role.BRANCH_MANAGER,
                  branchId: branchResolution.branchId,
                  isActive: true,
                },
                orderBy: { createdAt: 'asc' },
                select: { id: true },
              })
            : Promise.resolve(null),
          fastify.prisma.user.findFirst({
            where: { role: Role.ADMIN, isActive: true },
            orderBy: { createdAt: 'asc' },
            select: { id: true },
          }),
        ])

        const proposal = await fastify.prisma.changeProposal.create({
          data: {
            entityType: ChangeProposalEntityType.PROJECT,
            opportunityId: opportunity.id,
            requesterUserId: request.authUser.sub,
            reviewerUserId: firstBranchManager?.id ?? firstAdmin?.id ?? null,
            title: `Solicitud de conversión a proyecto: ${opportunity.title}`,
            beforePayload: toJsonValue(beforePayload),
            afterPayload: toJsonValue(afterPayload),
            diffPayload: toJsonValue(diffPayload),
          },
          include: {
            requesterUser: { select: { id: true, fullName: true, email: true } },
            reviewerUser: { select: { id: true, fullName: true, email: true } },
          },
        })

        await createProjectConversionRequestNotifications(fastify, {
          changeProposalId: proposal.id,
          opportunityId: opportunity.id,
          requesterName: requester?.fullName ?? 'Un usuario',
          opportunityTitle: opportunity.title,
          companyName: opportunity.company.name,
          branchId: branchResolution.branchId,
        })
        await writeAuditLog(
          fastify,
          request.authUser.sub,
          'change-proposal',
          proposal.id,
          'CREATE_PROJECT_CONVERSION_REQUEST',
          proposal
        )

        return reply.code(202).send({ proposal })
      } catch (error) {
        if (savedFile) {
          await storage.delete(savedFile.storageKey)
        }

        throw error
      }
    }
  )

  fastify.get(
    '/opportunities/:id/project-conversion-requests/:proposalId/purchase-order',
    {
      preHandler: fastify.authorize([Role.ADMIN, Role.USER, Role.BRANCH_MANAGER, Role.READ_ONLY]),
    },
    async (request, reply) => {
      const params = changeProposalParamsSchema.safeParse(request.params)

      if (!params.success) {
        return reply.code(400).send({ message: 'Id inválido' })
      }

      const proposal = await fastify.prisma.changeProposal.findFirst({
        where: {
          id: params.data.proposalId,
          opportunityId: params.data.id,
          entityType: ChangeProposalEntityType.PROJECT,
        },
        include: {
          opportunity: {
            select: {
              ownerUserId: true,
              branchId: true,
              collaborators: { select: { userId: true } },
            },
          },
        },
      })

      if (!proposal || !proposal.opportunity) {
        return reply.code(404).send({ message: 'Solicitud de conversión no encontrada' })
      }

      if (!canViewProject(request.authUser, proposal.opportunity)) {
        return reply.code(403).send({ message: 'Sin permisos para descargar esta orden de compra' })
      }

      const payload = projectConversionRequestPayloadSchema.safeParse(proposal.afterPayload)

      if (!payload.success) {
        return reply.code(409).send({ message: 'La solicitud guardada no tiene una OC válida' })
      }

      let download

      try {
        download = await getAttachmentStorage(
          payload.data.purchaseOrderDocument.storageProvider
        ).open(payload.data.purchaseOrderDocument.storageKey)
      } catch (error) {
        if (error instanceof UnsupportedAttachmentStorageError) {
          return reply.code(409).send({ message: 'Proveedor de adjuntos no configurado' })
        }

        throw error
      }

      if (!download) {
        return reply.code(404).send({ message: 'Archivo local no encontrado' })
      }

      const safeFileName = sanitizeAttachmentFileName(payload.data.purchaseOrderDocument.fileName)

      return reply
        .type(payload.data.purchaseOrderDocument.mimeType)
        .header('Content-Length', download.sizeBytes)
        .header(
          'Content-Disposition',
          `attachment; filename="${safeFileName}"; filename*=UTF-8''${encodeURIComponent(payload.data.purchaseOrderDocument.fileName)}`
        )
        .send(download.stream)
    }
  )

  fastify.patch(
    '/opportunities/:id/project-conversion-requests/:proposalId/review',
    {
      preHandler: fastify.authorize([Role.ADMIN, Role.BRANCH_MANAGER]),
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
          entityType: ChangeProposalEntityType.PROJECT,
        },
      })

      if (!proposal) {
        return reply.code(404).send({ message: 'Solicitud de conversión no encontrada' })
      }

      if (proposal.status !== ChangeProposalStatus.PENDIENTE) {
        return reply.code(409).send({ message: 'La solicitud ya fue revisada' })
      }

      const payload = projectConversionRequestPayloadSchema.safeParse(proposal.afterPayload)

      if (!payload.success) {
        return reply.code(409).send({
          message: 'La solicitud guardada ya no es válida para aplicar',
          issues: payload.error.flatten(),
        })
      }

      const opportunity = await fastify.prisma.opportunity.findUnique({
        where: { id: params.data.id },
        include: {
          project: true,
          contacts: true,
          collaborators: true,
        },
      })

      if (!opportunity) {
        return reply.code(404).send({ message: 'Oportunidad no encontrada' })
      }

      const reviewBranchId = payload.data.project.branchId ?? opportunity.branchId

      if (!canReviewProjectConversion(request.authUser, { branchId: reviewBranchId })) {
        return reply.code(403).send({
          message:
            'Solo Administración o el gerente de la sucursal responsable puede revisar esta conversión.',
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
        await deleteStoredConversionRequestDocument(payload.data)
        await writeAuditLog(
          fastify,
          request.authUser.sub,
          'change-proposal',
          proposal.id,
          'REJECT_PROJECT_CONVERSION_REQUEST',
          updatedProposal
        )

        return { proposal: updatedProposal }
      }

      if (opportunity.project) {
        return reply.code(409).send({ message: 'La oportunidad ya fue convertida a proyecto' })
      }

      if (!opportunity.contactId && opportunity.contacts.length === 0) {
        return reply
          .code(400)
          .send({ message: 'La oportunidad necesita al menos un contacto antes de convertirse' })
      }

      const fixedOwnerUserId = opportunity.ownerUserId ?? payload.data.project.ownerUserId ?? null

      if (fixedOwnerUserId) {
        const owner = await ensureActiveUser(fastify, fixedOwnerUserId)

        if (!owner) {
          return reply.code(400).send({ message: 'Responsable inválido' })
        }
      }

      const collaboratorUserIds = normalizeCollaboratorUserIds(
        payload.data.project.collaboratorUserIds ??
          opportunity.collaborators.map((collaborator) => collaborator.userId),
        fixedOwnerUserId
      )

      if (!(await assertAssignableUsers(fastify, collaboratorUserIds))) {
        return reply.code(400).send({ message: 'Uno o más colaboradores no son válidos' })
      }

      const purchaseOrderError = validatePurchaseOrderFields(payload.data.project)

      if (purchaseOrderError) {
        return reply.code(400).send({ message: purchaseOrderError })
      }

      const projectData = buildProjectData(
        { ...payload.data.project, ownerUserId: fixedOwnerUserId },
        {
          opportunityId: opportunity.id,
          companyId: opportunity.companyId,
          title: payload.data.project.title,
          ownerUserId: fixedOwnerUserId,
          branchId: payload.data.project.branchId ?? opportunity.branchId,
          currency: payload.data.project.currency,
          amountNet: payload.data.project.amountNet,
        }
      )

      const { project, updatedProposal } = await fastify.prisma.$transaction(async (tx) => {
        await tx.opportunity.update({
          where: { id: opportunity.id },
          data: {
            stage: OpportunityStage.NEGOCIACION,
            probability: 100,
            weightedAmount: opportunity.potentialValue,
          },
        })

        const createdProject = await tx.project.create({
          data: {
            ...projectData,
            collaborators: {
              create: collaboratorUserIds.map((userId) => ({ userId })),
            },
          },
          include: projectInclude(),
        })

        await tx.projectDocument.create({
          data: {
            projectId: createdProject.id,
            uploadedByUserId: proposal.requesterUserId,
            documentType: ProjectDocumentType.PURCHASE_ORDER,
            storageProvider: payload.data.purchaseOrderDocument.storageProvider,
            storageKey: payload.data.purchaseOrderDocument.storageKey,
            fileName: payload.data.purchaseOrderDocument.fileName,
            mimeType: payload.data.purchaseOrderDocument.mimeType,
            sizeBytes: payload.data.purchaseOrderDocument.sizeBytes,
          },
        })

        const reviewedProposal = await tx.changeProposal.update({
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

        return { project: createdProject, updatedProposal: reviewedProposal }
      })

      await resolveChangeProposalNotifications(fastify, proposal.id)
      await writeAuditLog(
        fastify,
        request.authUser.sub,
        'project',
        project.id,
        'APPROVE_PROJECT_CONVERSION_REQUEST',
        { proposalId: proposal.id, opportunityId: opportunity.id, projectData }
      )
      await writeAuditLog(
        fastify,
        request.authUser.sub,
        'change-proposal',
        proposal.id,
        'APPROVE',
        updatedProposal
      )

      return { proposal: updatedProposal, project }
    }
  )

  fastify.post(
    '/opportunities/:id/convert-to-project',
    {
      preHandler: fastify.authorize([Role.ADMIN]),
    },
    async (request, reply) => {
      const params = z.object({ id: z.string().min(1) }).safeParse(request.params)
      const parsed = convertOpportunitySchema.safeParse(request.body)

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
        include: {
          project: true,
          contacts: true,
          collaborators: true,
        },
      })

      if (!opportunity) {
        return reply.code(404).send({ message: 'Oportunidad no encontrada' })
      }

      if (opportunity.project) {
        return reply.code(409).send({ message: 'La oportunidad ya fue convertida a proyecto' })
      }

      if (!canManageOwnedResource(request.authUser, opportunity)) {
        return reply.code(403).send({
          message:
            'Solo el responsable principal o un administrador puede convertir esta oportunidad en proyecto.',
        })
      }

      if (parsed.data.status === ProjectStatus.CERRADO_COBRADO) {
        return reply.code(400).send({
          message: 'Convertí la oportunidad a proyecto activo, adjuntá la orden de compra y luego cerralo/cobralo',
        })
      }

      const purchaseOrderError = validatePurchaseOrderFields(parsed.data)

      if (purchaseOrderError) {
        return reply.code(400).send({ message: purchaseOrderError })
      }

      if (!opportunity.contactId && opportunity.contacts.length === 0) {
        return reply
          .code(400)
          .send({ message: 'La oportunidad necesita al menos un contacto antes de convertirse' })
      }

      const fixedOwnerUserId = opportunity.ownerUserId ?? request.authUser.sub

      if (fixedOwnerUserId) {
        const owner = await ensureActiveUser(fastify, fixedOwnerUserId)

        if (!owner) {
          return reply.code(400).send({ message: 'Responsable inválido' })
        }
      }

      const explicitCollaborators = parsed.data.collaboratorUserIds
      const collaboratorUserIds = normalizeCollaboratorUserIds(
        explicitCollaborators ?? opportunity.collaborators.map((collaborator) => collaborator.userId),
        fixedOwnerUserId
      )

      if (!(await assertAssignableUsers(fastify, collaboratorUserIds))) {
        return reply.code(400).send({ message: 'Uno o más colaboradores no son válidos' })
      }

      const branchResolution = await resolveProjectBranchId(fastify, {
        requestedBranchId: parsed.data.branchId,
        opportunityBranchId: opportunity.branchId,
        ownerUserId: fixedOwnerUserId,
        fallbackBranchId: request.authUser.branchId,
      })

      if (!branchResolution.ok) {
        return reply.code(400).send({ message: branchResolution.message })
      }

      const projectData = buildProjectData({ ...parsed.data, ownerUserId: fixedOwnerUserId, branchId: branchResolution.branchId }, {
        opportunityId: opportunity.id,
        companyId: opportunity.companyId,
        title: parsed.data.title ?? opportunity.title,
        ownerUserId: fixedOwnerUserId,
        branchId: branchResolution.branchId,
        currency: parsed.data.currency ?? opportunity.currency,
        amountNet: parsed.data.amountNet ?? opportunity.potentialValue,
      })

      const project = await fastify.prisma.$transaction(async (tx) => {
        await tx.opportunity.update({
          where: { id: opportunity.id },
          data: {
            stage: OpportunityStage.NEGOCIACION,
            probability: 100,
            weightedAmount: opportunity.potentialValue,
          },
        })

        return tx.project.create({
          data: {
            ...projectData,
            collaborators: {
              create: collaboratorUserIds.map((userId) => ({ userId })),
            },
          },
          include: projectInclude(),
        })
      })

      await writeAuditLog(
        fastify,
        request.authUser.sub,
        'opportunity',
        opportunity.id,
        'CONVERT_TO_PROJECT',
        projectData
      )

      return reply.code(201).send({ project })
    }
  )

  fastify.post(
    '/projects/:id/closure-requests',
    {
      preHandler: fastify.authorize(mutationRoles),
    },
    async (request, reply) => {
      const params = projectParamsSchema.safeParse(request.params)

      if (!params.success) {
        return reply.code(400).send({ message: 'Id inválido' })
      }

      const project = await fastify.prisma.project.findUnique({
        where: { id: params.data.id },
        include: {
          company: { select: { id: true, name: true } },
          documents: { select: { id: true, documentType: true } },
          changeProposals: {
            where: {
              entityType: ChangeProposalEntityType.PROJECT,
              status: ChangeProposalStatus.PENDIENTE,
              title: { startsWith: 'Solicitud de cierre:' },
            },
            select: { id: true },
          },
        },
      })

      if (!project) {
        return reply.code(404).send({ message: 'Proyecto no encontrado' })
      }

      if (!canManageOwnedResource(request.authUser, project)) {
        return reply.code(403).send({
          message:
            'Solo el responsable principal o un administrador puede solicitar el cierre del proyecto.',
        })
      }

      if (
        project.status === ProjectStatus.CERRADO_COBRADO ||
        project.status === ProjectStatus.CANCELADO
      ) {
        return reply.code(409).send({ message: 'El proyecto no admite solicitud de cierre en su estado actual' })
      }

      if (project.changeProposals.length > 0) {
        return reply.code(409).send({
          message: 'Ya existe una solicitud de cierre pendiente para este proyecto.',
        })
      }

      const hasInvoiceDocument = project.documents.some(
        (document) => document.documentType === ProjectDocumentType.INVOICE
      )

      if (!project.invoiceNumber || !project.invoiceDate || !project.invoiceDueDate || !hasInvoiceDocument) {
        return reply.code(400).send({
          message:
            'Para solicitar cierre primero cargá factura adjunta, número, fecha y vencimiento.',
        })
      }

      if (!project.deliveredAt) {
        return reply.code(400).send({
          message: 'Para solicitar cierre primero marcá el proyecto como entregado.',
        })
      }

      const requester = await fastify.prisma.user.findUnique({
        where: { id: request.authUser.sub },
        select: { fullName: true },
      })
      const firstBranchManager = await fastify.prisma.user.findFirst({
        where: { role: Role.BRANCH_MANAGER, branchId: project.branchId, isActive: true },
        orderBy: { createdAt: 'asc' },
        select: { id: true },
      })

      const beforePayload = {
        requestType: 'PROJECT_CLOSURE',
        project: {
          id: project.id,
          title: project.title,
          status: project.status,
        },
      }
      const afterPayload = {
        requestType: 'PROJECT_CLOSURE',
        checklist: {
          charged: true,
          delivered: true,
          invoiceNumber: project.invoiceNumber,
          invoiceDate: project.invoiceDate,
          invoiceDueDate: project.invoiceDueDate,
          deliveredAt: project.deliveredAt,
          invoiceDocument: true,
          deliveryNoteCount: project.documents.filter(
            (document) => document.documentType === ProjectDocumentType.DELIVERY_NOTE
          ).length,
        },
      }

      const proposal = await fastify.prisma.changeProposal.create({
        data: {
          entityType: ChangeProposalEntityType.PROJECT,
          projectId: project.id,
          requesterUserId: request.authUser.sub,
          reviewerUserId: firstBranchManager?.id ?? null,
          title: `Solicitud de cierre: ${project.title}`,
          beforePayload: toJsonValue(beforePayload),
          afterPayload: toJsonValue(afterPayload),
          diffPayload: toJsonValue({
            changes: [{ field: 'status', before: project.status, after: ProjectStatus.CERRADO_COBRADO }],
          }),
        },
        include: {
          requesterUser: { select: { id: true, fullName: true, email: true } },
          reviewerUser: { select: { id: true, fullName: true, email: true } },
        },
      })

      await createProjectClosureRequestNotifications(fastify, {
        changeProposalId: proposal.id,
        projectId: project.id,
        branchId: project.branchId,
        requesterName: requester?.fullName ?? 'Un usuario',
        projectTitle: project.title,
        companyName: project.company.name,
      })
      await writeAuditLog(
        fastify,
        request.authUser.sub,
        'change-proposal',
        proposal.id,
        'CREATE_PROJECT_CLOSURE_REQUEST',
        proposal
      )

      return reply.code(202).send({ proposal })
    }
  )

  fastify.patch(
    '/projects/:id/closure-requests/:proposalId/review',
    {
      preHandler: fastify.authorize([Role.ADMIN, Role.BRANCH_MANAGER]),
    },
    async (request, reply) => {
      const params = changeProposalParamsSchema.safeParse(request.params)
      const parsed = closureReviewSchema.safeParse(request.body)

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
          projectId: params.data.id,
          entityType: ChangeProposalEntityType.PROJECT,
          title: { startsWith: 'Solicitud de cierre:' },
        },
      })

      if (!proposal) {
        return reply.code(404).send({ message: 'Solicitud de cierre no encontrada' })
      }

      if (proposal.status !== ChangeProposalStatus.PENDIENTE) {
        return reply.code(409).send({ message: 'La solicitud ya fue revisada' })
      }

      const project = await fastify.prisma.project.findUnique({
        where: { id: params.data.id },
        include: {
          company: { select: { id: true, name: true } },
          documents: { select: { id: true, documentType: true } },
        },
      })

      if (!project) {
        return reply.code(404).send({ message: 'Proyecto no encontrado' })
      }

      if (!canReviewProjectClosure(request.authUser, project)) {
        return reply.code(403).send({
          message: 'Solo el Gerente de sucursal correspondiente o un Admin puede revisar este cierre.',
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

        await resolveProjectClosureNotifications(fastify, proposal.id)
        await writeAuditLog(
          fastify,
          request.authUser.sub,
          'change-proposal',
          proposal.id,
          'REJECT_PROJECT_CLOSURE_REQUEST',
          updatedProposal
        )

        return { proposal: updatedProposal }
      }

      const hasInvoiceDocument = project.documents.some(
        (document) => document.documentType === ProjectDocumentType.INVOICE
      )

      if (!project.invoiceNumber || !project.invoiceDate || !project.invoiceDueDate || !hasInvoiceDocument) {
        return reply.code(400).send({
          message: 'No se puede aprobar cierre sin factura adjunta, número, fecha y vencimiento.',
        })
      }

      if (!project.deliveredAt) {
        return reply.code(400).send({ message: 'No se puede aprobar cierre sin entrega marcada.' })
      }

      const collectedAmount =
        parsed.data.collectedAmount ??
        (project.collectedAmount ? Number(project.collectedAmount) : Number(project.amountGross))

      if (!Number.isFinite(collectedAmount) || collectedAmount <= 0) {
        return reply.code(400).send({ message: 'Cargá el monto cobrado validado' })
      }

      const collectionExchangeRate =
        parsed.data.collectionExchangeRate ??
        (project.collectionExchangeRate ? Number(project.collectionExchangeRate) : null)

      if (project.currency === Currency.ARS && (!collectionExchangeRate || collectionExchangeRate <= 0)) {
        return reply.code(400).send({
          message: 'Los proyectos en ARS necesitan tipo de cambio manual al momento del cobro',
        })
      }

      const now = new Date()
      const { updatedProject, updatedProposal } = await fastify.prisma.$transaction(async (tx) => {
        const closedProject = await tx.project.update({
          where: { id: project.id },
          data: {
            status: ProjectStatus.CERRADO_COBRADO,
            collectedAt: now,
            closedAt: now,
            finalizedAt: project.finalizedAt ?? now,
            collectedAmount,
            collectionExchangeRate,
          },
          include: {
            ...projectInclude(),
            company: { select: { id: true, name: true } },
          },
        })
        const reviewedProposal = await tx.changeProposal.update({
          where: { id: proposal.id },
          data: {
            status: ChangeProposalStatus.APROBADA,
            response,
            reviewerUserId: request.authUser.sub,
            reviewedAt: now,
          },
          include: {
            requesterUser: { select: { id: true, fullName: true, email: true } },
            reviewerUser: { select: { id: true, fullName: true, email: true } },
          },
        })

        return { updatedProject: closedProject, updatedProposal: reviewedProposal }
      })

      await resolveProjectClosureNotifications(fastify, proposal.id)
      await createFidelizationNotification(fastify, updatedProject)
      await writeAuditLog(
        fastify,
        request.authUser.sub,
        'project',
        updatedProject.id,
        'APPROVE_PROJECT_CLOSURE_REQUEST',
        { proposalId: proposal.id, collectedAmount, collectionExchangeRate }
      )
      await writeAuditLog(
        fastify,
        request.authUser.sub,
        'change-proposal',
        proposal.id,
        'APPROVE',
        updatedProposal
      )

      return { proposal: updatedProposal, project: updatedProject }
    }
  )

  fastify.patch(
    '/projects/:id',
    {
      preHandler: fastify.authorize(mutationRoles),
    },
    async (request, reply) => {
      const params = z.object({ id: z.string().min(1) }).safeParse(request.params)
      const parsed = projectPatchSchema.safeParse(request.body)

      if (!params.success) {
        return reply.code(400).send({ message: 'Id inválido' })
      }

      if (!parsed.success) {
        return reply.code(400).send({
          message: 'Payload inválido',
          issues: parsed.error.flatten(),
        })
      }

      if (parsed.data.status === ProjectStatus.CERRADO_COBRADO) {
        return reply.code(409).send({
          message:
            'El cierre/cobro se aprueba desde el checklist de cierre y la validación del Gerente de sucursal.',
        })
      }

      const existingProject = await fastify.prisma.project.findUnique({
        where: { id: params.data.id },
      })

      if (!existingProject) {
        return reply.code(404).send({ message: 'Proyecto no encontrado' })
      }

      if (!canManageOwnedResource(request.authUser, existingProject)) {
        return reply.code(403).send({
          message:
            'Solo el responsable principal o un administrador puede modificar este proyecto. Como colaborador, enviá una solicitud de cambio al responsable.',
        })
      }

      const requestedOwnerUserId =
        parsed.data.ownerUserId !== undefined ? parsed.data.ownerUserId ?? null : undefined
      const canBackfillMissingOwner =
        request.authUser.role === Role.ADMIN &&
        !existingProject.ownerUserId &&
        Boolean(requestedOwnerUserId)

      if (
        requestedOwnerUserId !== undefined &&
        requestedOwnerUserId !== existingProject.ownerUserId &&
        !canBackfillMissingOwner
      ) {
        return reply.code(409).send({ message: fixedOwnerChangeError('el proyecto') })
      }

      const nextOwnerUserId =
        requestedOwnerUserId !== undefined ? requestedOwnerUserId : existingProject.ownerUserId

      if (nextOwnerUserId) {
        const owner = await ensureActiveUser(fastify, nextOwnerUserId)

        if (!owner) {
          return reply.code(400).send({ message: 'Responsable inválido' })
        }
      }

      const collaboratorUserIds =
        parsed.data.collaboratorUserIds !== undefined
          ? normalizeCollaboratorUserIds(parsed.data.collaboratorUserIds, nextOwnerUserId)
          : null

      if (collaboratorUserIds && !(await assertAssignableUsers(fastify, collaboratorUserIds))) {
        return reply.code(400).send({ message: 'Uno o más colaboradores no son válidos' })
      }

      const amountNet = parsed.data.amountNet ?? existingProject.amountNet
      const taxPercent =
        parsed.data.taxPercent !== undefined
          ? parsed.data.taxPercent
          : existingProject.taxPercent
      const amounts = buildTaxAmounts(amountNet, taxPercent)
      const nextStatus = parsed.data.status ?? existingProject.status
      const nextCurrency = parsed.data.currency ?? existingProject.currency
      const nextDiscountPercent =
        parsed.data.discountPercent !== undefined
          ? parsed.data.discountPercent
          : existingProject.discountPercent
      const nextPurchaseOrderNumber =
        parsed.data.purchaseOrderNumber !== undefined
          ? parsed.data.purchaseOrderNumber
          : existingProject.purchaseOrderNumber
      const nextPurchaseOrderDate =
        parsed.data.purchaseOrderDate !== undefined
          ? parsed.data.purchaseOrderDate
          : existingProject.purchaseOrderDate
      const nextPurchaseOrderPaymentTerm =
        parsed.data.purchaseOrderPaymentTerm !== undefined
          ? parsed.data.purchaseOrderPaymentTerm
          : existingProject.purchaseOrderPaymentTerm
      const nextInvoiceNumber =
        parsed.data.invoiceNumber !== undefined
          ? parsed.data.invoiceNumber
          : existingProject.invoiceNumber
      const nextInvoiceDate =
        parsed.data.invoiceDate !== undefined ? parsed.data.invoiceDate : existingProject.invoiceDate
      const nextCollectedAt =
        parsed.data.collectedAt !== undefined ? parsed.data.collectedAt : existingProject.collectedAt
      const nextCollectedAmount =
        parsed.data.collectedAmount !== undefined
          ? parsed.data.collectedAmount
          : existingProject.collectedAmount
      const nextCollectionExchangeRate =
        parsed.data.collectionExchangeRate !== undefined
          ? parsed.data.collectionExchangeRate
          : existingProject.collectionExchangeRate
      const nextCommittedDeliveryDate =
        parsed.data.committedDeliveryDate !== undefined
          ? parsed.data.committedDeliveryDate
          : existingProject.committedDeliveryDate

      const approvalError = await validateApprovalRules(fastify, {
        opportunityId: existingProject.opportunityId,
        projectId: existingProject.id,
        discountPercent: nextDiscountPercent,
        committedDeliveryDate: nextCommittedDeliveryDate,
      })

      if (approvalError) {
        return reply.code(409).send({ message: approvalError })
      }

      const closingError = await validateClosingRules(fastify, existingProject.id, {
        status: nextStatus,
        currency: nextCurrency,
        purchaseOrderNumber: nextPurchaseOrderNumber,
        purchaseOrderDate: nextPurchaseOrderDate,
        purchaseOrderPaymentTerm: nextPurchaseOrderPaymentTerm,
        invoiceNumber: nextInvoiceNumber,
        invoiceDate: nextInvoiceDate,
        collectedAt: nextCollectedAt,
        collectedAmount: nextCollectedAmount,
        collectionExchangeRate: nextCollectionExchangeRate,
      })

      if (closingError) {
        return reply.code(400).send({ message: closingError })
      }

      const data: Prisma.ProjectUncheckedUpdateInput = {
        ...(parsed.data.ownerUserId !== undefined
          ? { ownerUserId: nextOwnerUserId }
          : {}),
        ...(parsed.data.title ? { title: normalizeRequiredText(parsed.data.title) } : {}),
        ...(parsed.data.status ? { status: parsed.data.status } : {}),
        ...(parsed.data.currency ? { currency: parsed.data.currency } : {}),
        ...(parsed.data.amountNet !== undefined || parsed.data.taxPercent !== undefined ? amounts : {}),
        ...(parsed.data.discountPercent !== undefined
          ? { discountPercent: parsed.data.discountPercent }
          : {}),
        ...(parsed.data.purchaseOrderNumber !== undefined
          ? { purchaseOrderNumber: normalizeOptionalText(parsed.data.purchaseOrderNumber) }
          : {}),
        ...(parsed.data.purchaseOrderDate !== undefined
          ? { purchaseOrderDate: parsed.data.purchaseOrderDate }
          : {}),
        ...(parsed.data.purchaseOrderPaymentTerm !== undefined
          ? { purchaseOrderPaymentTerm: normalizeOptionalText(parsed.data.purchaseOrderPaymentTerm) }
          : {}),
        ...(parsed.data.invoiceNumber !== undefined
          ? { invoiceNumber: normalizeOptionalText(parsed.data.invoiceNumber) }
          : {}),
        ...(parsed.data.invoiceDate !== undefined ? { invoiceDate: parsed.data.invoiceDate } : {}),
        ...(parsed.data.invoiceDueDate !== undefined
          ? { invoiceDueDate: parsed.data.invoiceDueDate }
          : {}),
        ...(parsed.data.billingNotes !== undefined
          ? { billingNotes: normalizeOptionalText(parsed.data.billingNotes) }
          : {}),
        ...(parsed.data.collectedAmount !== undefined
          ? { collectedAmount: parsed.data.collectedAmount }
          : {}),
        ...(parsed.data.collectionExchangeRate !== undefined
          ? { collectionExchangeRate: parsed.data.collectionExchangeRate }
          : {}),
        ...(parsed.data.expectedDeliveryDate !== undefined
          ? { expectedDeliveryDate: parsed.data.expectedDeliveryDate }
          : {}),
        ...(parsed.data.committedDeliveryDate !== undefined
          ? { committedDeliveryDate: parsed.data.committedDeliveryDate }
          : {}),
        ...(parsed.data.startedAt ? { startedAt: parsed.data.startedAt } : {}),
        ...(parsed.data.deliveredAt !== undefined ? { deliveredAt: parsed.data.deliveredAt } : {}),
        ...(parsed.data.finalizedAt !== undefined ? { finalizedAt: parsed.data.finalizedAt } : {}),
        ...(parsed.data.collectedAt !== undefined ? { collectedAt: parsed.data.collectedAt } : {}),
        ...(parsed.data.closedAt !== undefined ? { closedAt: parsed.data.closedAt } : {}),
        ...(parsed.data.notes !== undefined ? { notes: normalizeOptionalText(parsed.data.notes) } : {}),
      }

      const project = await fastify.prisma.project.update({
        where: { id: params.data.id },
        data,
        include: projectInclude(),
      })

      if (collaboratorUserIds) {
        await fastify.prisma.$transaction([
          fastify.prisma.projectCollaborator.deleteMany({
            where: { projectId: project.id },
          }),
          fastify.prisma.projectCollaborator.createMany({
            data: collaboratorUserIds.map((userId) => ({ projectId: project.id, userId })),
            skipDuplicates: true,
          }),
        ])
      }

      await writeAuditLog(
        fastify,
        request.authUser.sub,
        'project',
        project.id,
        request.authUser.role === Role.ADMIN ? 'ADMIN_UPDATE' : 'UPDATE',
        data
      )

      const refreshedProject = await fastify.prisma.project.findUnique({
        where: { id: project.id },
        include: projectInclude(),
      })

      return { project: refreshedProject }
    }
  )

  fastify.post(
    '/projects/:id/change-proposals',
    {
      preHandler: fastify.authorize(mutationRoles),
    },
    async (request, reply) => {
      const params = projectParamsSchema.safeParse(request.params)
      const parsed = projectPatchSchema.safeParse(request.body)

      if (!params.success) {
        return reply.code(400).send({ message: 'Id inválido' })
      }

      if (!parsed.success) {
        return reply.code(400).send({
          message: 'Payload inválido',
          issues: parsed.error.flatten(),
        })
      }

      const existingProject = await fastify.prisma.project.findUnique({
        where: { id: params.data.id },
        include: {
          collaborators: true,
          ownerUser: { select: { id: true, fullName: true, email: true } },
        },
      })

      if (!existingProject) {
        return reply.code(404).send({ message: 'Proyecto no encontrado' })
      }

      if (!canViewProject(request.authUser, existingProject)) {
        return reply.code(403).send({
          message:
            'No tenés permisos para ver este proyecto. El responsable puede agregarte como colaborador.',
        })
      }

      if (canManageOwnedResource(request.authUser, existingProject)) {
        return reply.code(400).send({
          message: 'El responsable principal o un administrador debe editar directamente, no proponer cambios.',
        })
      }

      if (!existingProject.ownerUserId) {
        return reply.code(409).send({
          message: 'El proyecto no tiene responsable principal para revisar propuestas.',
        })
      }

      if (
        parsed.data.ownerUserId !== undefined &&
        (parsed.data.ownerUserId ?? null) !== existingProject.ownerUserId
      ) {
        return reply.code(409).send({ message: fixedOwnerChangeError('el proyecto') })
      }

      const plan = await buildProjectPatchPlan(fastify, existingProject, parsed.data)

      if (!plan.ok) {
        return reply.code(plan.statusCode).send({ message: plan.message })
      }

      const beforePayload = projectSnapshot(existingProject)
      const afterPayload = mergeProjectSnapshot(beforePayload, parsed.data, plan)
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
          entityType: ChangeProposalEntityType.PROJECT,
          projectId: existingProject.id,
          requesterUserId: request.authUser.sub,
          reviewerUserId: existingProject.ownerUserId,
          title: `Propuesta de cambio: ${existingProject.title}`,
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
        entityType: ChangeProposalEntityType.PROJECT,
        reviewerUserId: existingProject.ownerUserId,
        requesterName: requester?.fullName ?? 'Un colaborador',
        entityTitle: existingProject.title,
        projectId: existingProject.id,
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
    '/projects/:id/change-proposals/:proposalId/review',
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
          projectId: params.data.id,
        },
      })

      if (!proposal) {
        return reply.code(404).send({ message: 'Propuesta no encontrada' })
      }

      if (proposal.status !== ChangeProposalStatus.PENDIENTE) {
        return reply.code(409).send({ message: 'La propuesta ya fue revisada' })
      }

      const existingProject = await fastify.prisma.project.findUnique({
        where: { id: params.data.id },
        include: { collaborators: true },
      })

      if (!existingProject) {
        return reply.code(404).send({ message: 'Proyecto no encontrado' })
      }

      if (!canManageOwnedResource(request.authUser, existingProject)) {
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

      const afterPayload = projectPatchSchema.safeParse(proposal.afterPayload)

      if (!afterPayload.success) {
        return reply.code(409).send({
          message: 'La propuesta guardada ya no es válida para aplicar',
          issues: afterPayload.error.flatten(),
        })
      }

      const plan = await buildProjectPatchPlan(fastify, existingProject, afterPayload.data)

      if (!plan.ok) {
        return reply.code(plan.statusCode).send({ message: plan.message })
      }

      const project = await applyProjectPatchPlan(fastify, existingProject.id, plan)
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
        'project',
        project.id,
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

      return { proposal: updatedProposal, project }
    }
  )

  fastify.delete(
    '/projects/:id',
    {
      preHandler: fastify.authorize([Role.ADMIN]),
    },
    async (request, reply) => {
      const params = z.object({ id: z.string().min(1) }).safeParse(request.params)

      if (!params.success) {
        return reply.code(400).send({ message: 'Id inválido' })
      }

      const project = await fastify.prisma.project.findUnique({
        where: { id: params.data.id },
        select: {
          id: true,
          title: true,
          opportunityId: true,
          companyId: true,
          status: true,
          documents: {
            select: {
              id: true,
              storageProvider: true,
              storageKey: true,
              fileName: true,
            },
          },
          _count: {
            select: {
              activities: true,
              internalTasks: true,
              commitments: true,
              documents: true,
            },
          },
        },
      })

      if (!project) {
        return reply.code(404).send({ message: 'Proyecto no encontrado' })
      }

      const documentStorageEntries: Array<{
        storage: AttachmentStorageAdapter
        storageKey: string
        fileName: string
      }> = []

      for (const document of project.documents) {
        try {
          documentStorageEntries.push({
            storage: getAttachmentStorage(document.storageProvider),
            storageKey: document.storageKey,
            fileName: document.fileName,
          })
        } catch (error) {
          if (error instanceof UnsupportedAttachmentStorageError) {
            return reply.code(409).send({ message: 'Proveedor de adjuntos no configurado' })
          }

          throw error
        }
      }

      await fastify.prisma.$transaction([
        fastify.prisma.notification.deleteMany({
          where: { projectId: project.id },
        }),
        fastify.prisma.project.delete({
          where: { id: params.data.id },
        }),
      ])

      const storageDeleteResults = await Promise.allSettled(
        documentStorageEntries.map((document) => document.storage.delete(document.storageKey))
      )

      storageDeleteResults.forEach((result, index) => {
        if (result.status === 'rejected') {
          fastify.log.warn(
            {
              projectId: project.id,
              fileName: documentStorageEntries[index]?.fileName,
              error: result.reason,
            },
            'Project document file could not be deleted after project deletion'
          )
        }
      })

      await writeAuditLog(fastify, request.authUser.sub, 'project', project.id, 'DELETE', project)

      return reply.code(204).send()
    }
  )
}
