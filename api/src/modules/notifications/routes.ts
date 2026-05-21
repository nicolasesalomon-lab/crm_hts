import {
  CommitmentStatus,
  InternalTaskStatus,
  NotificationSeverity,
  NotificationStatus,
  OpportunityStage,
  ProjectDocumentType,
  ProjectStatus,
  Role,
} from '@prisma/client'
import type { FastifyInstance, FastifyPluginAsync } from 'fastify'
import { z } from 'zod'
import { getAlertThresholds } from '../settings/alert-thresholds.js'

const notificationQuerySchema = z.object({
  unreadOnly: z.coerce.boolean().optional(),
  limit: z.coerce.number().int().min(1).max(100).optional(),
  severity: z.nativeEnum(NotificationSeverity).optional(),
  status: z.nativeEnum(NotificationStatus).optional(),
  type: z.string().trim().optional(),
  scope: z.enum(['mine', 'all']).optional(),
})

const notificationStatusBodySchema = z
  .object({
    status: z.nativeEnum(NotificationStatus),
    snoozedUntil: z.coerce.date().optional().nullable(),
  })
  .refine((data) => data.status !== NotificationStatus.SNOOZED || Boolean(data.snoozedUntil), {
    path: ['snoozedUntil'],
    message: 'Para posponer una alerta se necesita fecha de reaparición',
  })

type NotificationRecipient = {
  userId?: string | null
  departmentId?: string | null
}

type CurrentUser = {
  id: string
  role: Role
  departmentId: string | null
}

type NotificationNaturalKeyInput = {
  type: string
  userId?: string | null
  departmentId?: string | null
  taskId?: string | null
  activityId?: string | null
  commitmentId?: string | null
  changeProposalId?: string | null
  projectId?: string | null
  opportunityId?: string | null
}

function addDays(date: Date, days: number) {
  const nextDate = new Date(date)
  nextDate.setUTCDate(nextDate.getUTCDate() + days)
  return nextDate
}

function normalizeOwnerLookup(value: string | null | undefined) {
  return (value ?? '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .trim()
    .toLowerCase()
}

function getActivityFollowUpKeys(activity: {
  projectId: string | null
  opportunityId: string | null
  contactId: string | null
  companyId: string
}) {
  const keys: string[] = []

  if (activity.projectId) keys.push(`project:${activity.projectId}`)
  if (activity.opportunityId) keys.push(`opportunity:${activity.opportunityId}`)
  if (activity.contactId) keys.push(`contact:${activity.contactId}`)

  if (keys.length === 0) {
    keys.push(`company:${activity.companyId}`)
  }

  return keys
}

function severityForDueDate(dueAt: Date | null, fallback = NotificationSeverity.INFO) {
  if (!dueAt) {
    return fallback
  }

  return dueAt.getTime() < Date.now()
    ? NotificationSeverity.CRITICAL
    : NotificationSeverity.WARNING
}

function parsePaymentTermDays(term: string | null) {
  if (!term) {
    return null
  }

  const normalized = term.trim().toLowerCase()

  if (!normalized) {
    return null
  }

  if (
    normalized.includes('contado') ||
    normalized.includes('contra entrega') ||
    normalized.includes('inmediato')
  ) {
    return 0
  }

  const match = normalized.match(/\d{1,3}/)
  return match ? Number.parseInt(match[0], 10) : null
}

function getCollectionDueDate(invoiceDate: Date | null, paymentTerm: string | null) {
  if (!invoiceDate) {
    return null
  }

  return addDays(invoiceDate, parsePaymentTermDays(paymentTerm) ?? 0)
}

function uniqRecipients(recipients: NotificationRecipient[]) {
  const seen = new Set<string>()
  const normalized: NotificationRecipient[] = []

  for (const recipient of recipients) {
    const userId = recipient.userId ?? null
    const departmentId = recipient.departmentId ?? null

    if (!userId && !departmentId) {
      continue
    }

    const key = userId ? `user:${userId}` : `department:${departmentId}`

    if (seen.has(key)) {
      continue
    }

    seen.add(key)
    normalized.push({ userId, departmentId })
  }

  return normalized
}

async function getAdminRecipients(fastify: FastifyInstance) {
  const admins = await fastify.prisma.user.findMany({
    where: { role: Role.ADMIN, isActive: true },
    select: { id: true },
  })

  return admins.map((admin) => ({ userId: admin.id }))
}

async function getBranchManagerRecipients(
  fastify: FastifyInstance,
  branchId: string | null,
  admins: NotificationRecipient[]
) {
  const branchManagers = branchId
    ? await fastify.prisma.user.findMany({
        where: { role: Role.BRANCH_MANAGER, branchId, isActive: true },
        select: { id: true },
      })
    : []

  return branchManagers.length > 0
    ? branchManagers.map((manager) => ({ userId: manager.id }))
    : admins
}

function ownerOrAdmins(ownerUserId: string | null, admins: NotificationRecipient[]) {
  return ownerUserId ? [{ userId: ownerUserId }] : admins
}

function notificationNaturalKey(input: NotificationNaturalKeyInput) {
  return [
    input.type,
    input.userId ?? '',
    input.departmentId ?? '',
    input.taskId ?? '',
    input.activityId ?? '',
    input.commitmentId ?? '',
    input.changeProposalId ?? '',
    input.projectId ?? '',
    input.opportunityId ?? '',
  ].join('|')
}

function notificationSortRank(notification: {
  status: NotificationStatus
  readAt: Date | null
  createdAt: Date
}) {
  const statusRank = {
    [NotificationStatus.SNOOZED]: 0,
    [NotificationStatus.ACTIVE]: 1,
    [NotificationStatus.RESOLVED]: 2,
  }[notification.status]
  const readRank = notification.readAt ? 1 : 0

  return `${statusRank}:${readRank}:${notification.createdAt.getTime()}`
}

async function createNotificationIfMissing(
  fastify: FastifyInstance,
  input: {
    type: string
    title: string
    message?: string | null
    dueAt?: Date | null
    userId?: string | null
    departmentId?: string | null
    taskId?: string | null
    activityId?: string | null
    commitmentId?: string | null
    changeProposalId?: string | null
    projectId?: string | null
    opportunityId?: string | null
    severity?: NotificationSeverity
  }
) {
  if (!input.userId && !input.departmentId) {
    return
  }

  const dueAt = input.dueAt ?? null
  const severity = input.severity ?? severityForDueDate(dueAt)
  const naturalKey = notificationNaturalKey(input)

  await fastify.prisma.$transaction(async (tx) => {
    await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${naturalKey}))`

    const existing = await tx.notification.findFirst({
      where: {
        type: input.type,
        userId: input.userId ?? null,
        departmentId: input.departmentId ?? null,
        taskId: input.taskId ?? null,
        activityId: input.activityId ?? null,
        commitmentId: input.commitmentId ?? null,
        changeProposalId: input.changeProposalId ?? null,
        projectId: input.projectId ?? null,
        opportunityId: input.opportunityId ?? null,
      },
      orderBy: [{ status: 'asc' }, { createdAt: 'asc' }],
      select: { id: true, status: true, snoozedUntil: true },
    })

    if (existing) {
      if (existing.status === NotificationStatus.RESOLVED) {
        return
      }

      const snoozeExpired =
        existing.status === NotificationStatus.SNOOZED &&
        existing.snoozedUntil &&
        existing.snoozedUntil.getTime() <= Date.now()

      await tx.notification.update({
        where: { id: existing.id },
        data: {
          title: input.title,
          message: input.message ?? null,
          dueAt,
          severity,
          ...(snoozeExpired
            ? { status: NotificationStatus.ACTIVE, snoozedUntil: null, readAt: null }
            : {}),
        },
      })
      return
    }

    await tx.notification.create({
      data: {
        type: input.type,
        title: input.title,
        message: input.message ?? null,
        dueAt,
        userId: input.userId ?? null,
        departmentId: input.departmentId ?? null,
        taskId: input.taskId ?? null,
        activityId: input.activityId ?? null,
        commitmentId: input.commitmentId ?? null,
        changeProposalId: input.changeProposalId ?? null,
        projectId: input.projectId ?? null,
        opportunityId: input.opportunityId ?? null,
        severity,
        status: NotificationStatus.ACTIVE,
      },
    })
  })
}

async function notifyRecipients(
  fastify: FastifyInstance,
  recipients: NotificationRecipient[],
  input: Omit<Parameters<typeof createNotificationIfMissing>[1], 'userId' | 'departmentId'>
) {
  for (const recipient of uniqRecipients(recipients)) {
    await createNotificationIfMissing(fastify, {
      ...input,
      userId: recipient.userId,
      departmentId: recipient.departmentId,
    })
  }
}

async function resolveNotificationsOutsideRecipients(
  fastify: FastifyInstance,
  input: {
    type: string
    recipients: NotificationRecipient[]
    activityId?: string | null
  }
) {
  const recipients = uniqRecipients(input.recipients)

  if (recipients.length === 0) {
    return
  }

  const now = new Date()

  await fastify.prisma.notification.updateMany({
    where: {
      type: input.type,
      ...(input.activityId ? { activityId: input.activityId } : {}),
      status: { not: NotificationStatus.RESOLVED },
      NOT: {
        OR: recipients.map((recipient) =>
          recipient.userId
            ? { userId: recipient.userId }
            : { departmentId: recipient.departmentId ?? null }
        ),
      },
    },
    data: {
      status: NotificationStatus.RESOLVED,
      readAt: now,
      resolvedAt: now,
    },
  })
}

async function resolveTaskAssignedNotifications(
  fastify: FastifyInstance,
  taskId: string,
  recipients: NotificationRecipient[]
) {
  const normalizedRecipients = uniqRecipients(recipients)

  if (normalizedRecipients.length === 0) {
    return
  }

  const now = new Date()

  await fastify.prisma.notification.updateMany({
    where: {
      taskId,
      type: 'TASK_ASSIGNED',
      status: { not: NotificationStatus.RESOLVED },
      OR: normalizedRecipients.map((recipient) =>
        recipient.userId
          ? { userId: recipient.userId }
          : { departmentId: recipient.departmentId ?? null }
      ),
    },
    data: {
      status: NotificationStatus.RESOLVED,
      readAt: now,
      resolvedAt: now,
    },
  })
}

function visibilityWhere(currentUser: CurrentUser, scope: 'mine' | 'all' | undefined) {
  if (scope === 'all' && currentUser.role === Role.ADMIN) {
    return {}
  }

  return {
    OR: [
      { userId: currentUser.id },
      ...(currentUser.departmentId ? [{ departmentId: currentUser.departmentId }] : []),
    ],
  }
}

function entityNotInOrAny(ids: string[]) {
  return ids.length > 0 ? { notIn: ids } : { not: null }
}

async function reactivateExpiredSnoozes(fastify: FastifyInstance) {
  await fastify.prisma.notification.updateMany({
    where: {
      status: NotificationStatus.SNOOZED,
      snoozedUntil: { lte: new Date() },
    },
    data: {
      status: NotificationStatus.ACTIVE,
      snoozedUntil: null,
      readAt: null,
    },
  })
}

async function deleteDuplicateNotifications(fastify: FastifyInstance) {
  const notifications = await fastify.prisma.notification.findMany({
    select: {
      id: true,
      type: true,
      userId: true,
      departmentId: true,
      taskId: true,
      activityId: true,
      commitmentId: true,
      changeProposalId: true,
      projectId: true,
      opportunityId: true,
      status: true,
      readAt: true,
      createdAt: true,
    },
    orderBy: [{ createdAt: 'asc' }],
    take: 5000,
  })
  const byKey = new Map<string, typeof notifications>()

  for (const notification of notifications) {
    const key = notificationNaturalKey(notification)
    const group = byKey.get(key) ?? []
    group.push(notification)
    byKey.set(key, group)
  }

  const duplicateIds: string[] = []

  for (const group of byKey.values()) {
    if (group.length <= 1) {
      continue
    }

    const [keep, ...duplicates] = group.sort((left, right) =>
      notificationSortRank(left).localeCompare(notificationSortRank(right))
    )

    if (!keep) {
      continue
    }

    duplicateIds.push(...duplicates.map((notification) => notification.id))
  }

  if (duplicateIds.length > 0) {
    await fastify.prisma.notification.deleteMany({
      where: { id: { in: duplicateIds } },
    })
  }
}

async function resolveClearedNotifications(
  fastify: FastifyInstance,
  currentIds: {
    taskDue: string[]
    activityDue: string[]
    commitmentDue: string[]
    pendingCollection: string[]
    collectionOverdue: string[]
    deliveryOverdue: string[]
    missingPurchaseOrder: string[]
    missingInvoice: string[]
    wonWithoutProject: string[]
    staleOpportunity: string[]
    staleProject: string[]
    opportunityMissingContact: string[]
    opportunityMissingOwner: string[]
  }
) {
  const now = new Date()

  await fastify.prisma.notification.updateMany({
    where: {
      type: 'TASK_DUE',
      status: { not: NotificationStatus.RESOLVED },
      taskId: entityNotInOrAny(currentIds.taskDue),
    },
    data: { status: NotificationStatus.RESOLVED, resolvedAt: now },
  })

  await fastify.prisma.notification.updateMany({
    where: {
      type: 'ACTIVITY_DUE',
      status: { not: NotificationStatus.RESOLVED },
      activityId: entityNotInOrAny(currentIds.activityDue),
    },
    data: { status: NotificationStatus.RESOLVED, resolvedAt: now },
  })

  await fastify.prisma.notification.updateMany({
    where: {
      type: 'COMMITMENT_DUE',
      status: { not: NotificationStatus.RESOLVED },
      commitmentId: entityNotInOrAny(currentIds.commitmentDue),
    },
    data: { status: NotificationStatus.RESOLVED, resolvedAt: now },
  })

  const projectTypes: Array<[string, string[]]> = [
    ['PROJECT_PENDING_COLLECTION', currentIds.pendingCollection],
    ['PROJECT_COLLECTION_OVERDUE', currentIds.collectionOverdue],
    ['PROJECT_DELIVERY_OVERDUE', currentIds.deliveryOverdue],
    ['PROJECT_MISSING_PURCHASE_ORDER', currentIds.missingPurchaseOrder],
    ['PROJECT_MISSING_INVOICE', currentIds.missingInvoice],
    ['PROJECT_STALE', currentIds.staleProject],
  ]

  for (const [type, ids] of projectTypes) {
    await fastify.prisma.notification.updateMany({
      where: {
        type,
        status: { not: NotificationStatus.RESOLVED },
        projectId: entityNotInOrAny(ids),
      },
      data: { status: NotificationStatus.RESOLVED, resolvedAt: now },
    })
  }

  const opportunityTypes: Array<[string, string[]]> = [
    ['OPPORTUNITY_WON_WITHOUT_PROJECT', currentIds.wonWithoutProject],
    ['OPPORTUNITY_STALE', currentIds.staleOpportunity],
    ['OPPORTUNITY_MISSING_CONTACT', currentIds.opportunityMissingContact],
    ['OPPORTUNITY_MISSING_OWNER', currentIds.opportunityMissingOwner],
  ]

  for (const [type, ids] of opportunityTypes) {
    await fastify.prisma.notification.updateMany({
      where: {
        type,
        status: { not: NotificationStatus.RESOLVED },
        opportunityId: entityNotInOrAny(ids),
      },
      data: { status: NotificationStatus.RESOLVED, resolvedAt: now },
    })
  }
}

async function ensureDerivedNotifications(fastify: FastifyInstance) {
  const now = new Date()
  const thresholds = await getAlertThresholds(fastify)
  const admins = await getAdminRecipients(fastify)
  const taskSoon = addDays(now, thresholds.taskDueSoonDays)
  const commitmentSoon = addDays(now, thresholds.commitmentDueSoonDays)
  const staleOpportunityCutoff = addDays(now, -thresholds.opportunityStaleDays)
  const staleProjectCutoff = addDays(now, -thresholds.projectNoActivityDays)
  const finalizedCollectionCutoff = addDays(now, -thresholds.finalizedCollectionDays)
  const currentIds = {
    taskDue: [] as string[],
    activityDue: [] as string[],
    commitmentDue: [] as string[],
    pendingCollection: [] as string[],
    collectionOverdue: [] as string[],
    deliveryOverdue: [] as string[],
    missingPurchaseOrder: [] as string[],
    missingInvoice: [] as string[],
    wonWithoutProject: [] as string[],
    staleOpportunity: [] as string[],
    staleProject: [] as string[],
    opportunityMissingContact: [] as string[],
    opportunityMissingOwner: [] as string[],
  }

  await reactivateExpiredSnoozes(fastify)

  const tasks = await fastify.prisma.internalTask.findMany({
    where: {
      status: { notIn: [InternalTaskStatus.RESUELTA, InternalTaskStatus.CANCELADA] },
      neededBy: { lte: taskSoon },
    },
    select: {
      id: true,
      title: true,
      neededBy: true,
      assigneeUserId: true,
      assigneeDepartmentId: true,
      requesterUserId: true,
    },
    take: 200,
  })

  for (const task of tasks) {
    currentIds.taskDue.push(task.id)
    const recipients = [
      { userId: task.assigneeUserId },
      { departmentId: task.assigneeDepartmentId },
      { userId: task.requesterUserId },
    ]

    await notifyRecipients(
      fastify,
      recipients,
      {
        type: 'TASK_DUE',
        taskId: task.id,
        dueAt: task.neededBy,
        title:
          task.neededBy && task.neededBy.getTime() < now.getTime()
            ? 'Solicitud interna vencida'
            : 'Solicitud interna próxima',
        message: task.title,
      }
    )
    await resolveTaskAssignedNotifications(fastify, task.id, recipients)
  }

  const activeUsers = await fastify.prisma.user.findMany({
    where: { isActive: true },
    select: { id: true, fullName: true },
  })
  const userIdByOwnerName = new Map(
    activeUsers.map((user) => [normalizeOwnerLookup(user.fullName), user.id])
  )

  const activityFollowUps = await fastify.prisma.activity.findMany({
    where: {
      nextActionDate: { not: null },
    },
    select: {
      id: true,
      companyId: true,
      contactId: true,
      opportunityId: true,
      projectId: true,
      subject: true,
      nextAction: true,
      nextActionDate: true,
      happenedAt: true,
      updatedAt: true,
      company: { select: { name: true } },
      contact: { select: { fullName: true, ownerName: true } },
      opportunity: { select: { title: true, ownerUserId: true } },
      project: { select: { title: true, ownerUserId: true } },
    },
    orderBy: [{ happenedAt: 'desc' }, { updatedAt: 'desc' }],
    take: 1000,
  })
  const seenActivityFollowUpKeys = new Set<string>()

  for (const activity of activityFollowUps) {
    const followUpKeys = getActivityFollowUpKeys(activity)

    if (followUpKeys.some((key) => seenActivityFollowUpKeys.has(key))) {
      continue
    }

    followUpKeys.forEach((key) => seenActivityFollowUpKeys.add(key))

    if (!activity.nextActionDate || activity.nextActionDate.getTime() > now.getTime()) {
      continue
    }

    currentIds.activityDue.push(activity.id)

    const contactOwnerUserId = userIdByOwnerName.get(normalizeOwnerLookup(activity.contact?.ownerName))
    const responsibleUserId =
      activity.project?.ownerUserId ?? activity.opportunity?.ownerUserId ?? contactOwnerUserId
    const recipients = uniqRecipients([{ userId: responsibleUserId }])
    const contextTitle =
      activity.project?.title ?? activity.opportunity?.title ?? activity.contact?.fullName ?? activity.company.name

    const targetRecipients = recipients.length > 0 ? recipients : admins

    await notifyRecipients(fastify, targetRecipients, {
      type: 'ACTIVITY_DUE',
      activityId: activity.id,
      dueAt: activity.nextActionDate,
      severity: NotificationSeverity.CRITICAL,
      title: 'Actividad con seguimiento vencido',
      message: `${contextTitle}: ${activity.nextAction ?? activity.subject}`,
    })
    await resolveNotificationsOutsideRecipients(fastify, {
      type: 'ACTIVITY_DUE',
      activityId: activity.id,
      recipients: targetRecipients,
    })
  }

  const commitments = await fastify.prisma.commitment.findMany({
    where: {
      status: { in: [CommitmentStatus.PENDIENTE, CommitmentStatus.CONFIRMADO] },
      dueDate: { lte: commitmentSoon },
    },
    select: {
      id: true,
      title: true,
      value: true,
      dueDate: true,
      ownerUserId: true,
      createdByUserId: true,
    },
    take: 200,
  })

  for (const commitment of commitments) {
    currentIds.commitmentDue.push(commitment.id)
    await notifyRecipients(
      fastify,
      [{ userId: commitment.ownerUserId }, { userId: commitment.createdByUserId }],
      {
        type: 'COMMITMENT_DUE',
        commitmentId: commitment.id,
        dueAt: commitment.dueDate,
        title:
          commitment.dueDate && commitment.dueDate.getTime() < now.getTime()
            ? 'Compromiso vencido'
            : 'Compromiso próximo',
        message: `${commitment.title}: ${commitment.value}`,
      }
    )
  }

  const projectsPendingCollection = await fastify.prisma.project.findMany({
    where: {
      status: ProjectStatus.FINALIZADO,
      collectedAt: null,
      OR: [{ finalizedAt: null }, { finalizedAt: { lte: finalizedCollectionCutoff } }],
    },
    select: { id: true, title: true, finalizedAt: true, ownerUserId: true },
    take: 200,
  })

  for (const project of projectsPendingCollection) {
    currentIds.pendingCollection.push(project.id)
    await notifyRecipients(fastify, ownerOrAdmins(project.ownerUserId, admins), {
      type: 'PROJECT_PENDING_COLLECTION',
      projectId: project.id,
      dueAt: project.finalizedAt,
      severity: NotificationSeverity.WARNING,
      title: 'Proyecto finalizado pendiente de cobro',
      message: project.title,
    })
  }

  const projectsForCollection = await fastify.prisma.project.findMany({
    where: {
      status: { notIn: [ProjectStatus.CERRADO_COBRADO, ProjectStatus.CANCELADO] },
      collectedAt: null,
      invoiceDueDate: { not: null },
    },
    select: {
      id: true,
      title: true,
      invoiceDueDate: true,
      ownerUserId: true,
      branchId: true,
    },
    take: 300,
  })

  for (const project of projectsForCollection) {
    const dueDate = project.invoiceDueDate

    if (!dueDate || dueDate.getTime() > now.getTime()) {
      continue
    }

    currentIds.collectionOverdue.push(project.id)
    await notifyRecipients(fastify, await getBranchManagerRecipients(fastify, project.branchId, admins), {
      type: 'PROJECT_COLLECTION_OVERDUE',
      projectId: project.id,
      dueAt: dueDate,
      severity: NotificationSeverity.CRITICAL,
      title: 'Cobro vencido según factura',
      message: project.title,
    })
  }

  const projectsDeliveryOverdue = await fastify.prisma.project.findMany({
    where: {
      status: { in: [ProjectStatus.ACTIVO, ProjectStatus.EN_PAUSA, ProjectStatus.FINALIZADO] },
      deliveredAt: null,
      committedDeliveryDate: { lt: now },
    },
    select: { id: true, title: true, committedDeliveryDate: true, ownerUserId: true },
    take: 200,
  })

  for (const project of projectsDeliveryOverdue) {
    currentIds.deliveryOverdue.push(project.id)
    await notifyRecipients(fastify, ownerOrAdmins(project.ownerUserId, admins), {
      type: 'PROJECT_DELIVERY_OVERDUE',
      projectId: project.id,
      dueAt: project.committedDeliveryDate,
      severity: NotificationSeverity.CRITICAL,
      title: 'Fecha comprometida de entrega vencida',
      message: project.title,
    })
  }

  const projectsMissingPurchaseOrder = await fastify.prisma.project.findMany({
    where: {
      status: { in: [ProjectStatus.ACTIVO, ProjectStatus.EN_PAUSA, ProjectStatus.FINALIZADO] },
      OR: [
        { purchaseOrderNumber: null },
        { purchaseOrderDate: null },
        { purchaseOrderPaymentTerm: null },
        { documents: { none: { documentType: ProjectDocumentType.PURCHASE_ORDER } } },
      ],
    },
    select: { id: true, title: true, startedAt: true, ownerUserId: true },
    take: 200,
  })

  for (const project of projectsMissingPurchaseOrder) {
    currentIds.missingPurchaseOrder.push(project.id)
    await notifyRecipients(fastify, ownerOrAdmins(project.ownerUserId, admins), {
      type: 'PROJECT_MISSING_PURCHASE_ORDER',
      projectId: project.id,
      dueAt: project.startedAt,
      severity: NotificationSeverity.WARNING,
      title: 'Proyecto con OC incompleta',
      message: project.title,
    })
  }

  const projectsMissingInvoice = await fastify.prisma.project.findMany({
    where: {
      status: ProjectStatus.FINALIZADO,
      OR: [
        { invoiceNumber: null },
        { invoiceDate: null },
        { invoiceDueDate: null },
        { documents: { none: { documentType: ProjectDocumentType.INVOICE } } },
      ],
    },
    select: { id: true, title: true, finalizedAt: true, ownerUserId: true },
    take: 200,
  })

  for (const project of projectsMissingInvoice) {
    currentIds.missingInvoice.push(project.id)
    await notifyRecipients(fastify, ownerOrAdmins(project.ownerUserId, admins), {
      type: 'PROJECT_MISSING_INVOICE',
      projectId: project.id,
      dueAt: project.finalizedAt,
      severity: NotificationSeverity.WARNING,
      title: 'Proyecto finalizado sin factura completa',
      message: project.title,
    })
  }

  const wonOpportunitiesWithoutProject = await fastify.prisma.opportunity.findMany({
    where: {
      stage: OpportunityStage.GANADO,
      project: null,
    },
    select: { id: true, title: true, updatedAt: true, ownerUserId: true },
    take: 200,
  })

  for (const opportunity of wonOpportunitiesWithoutProject) {
    currentIds.wonWithoutProject.push(opportunity.id)
    await notifyRecipients(fastify, ownerOrAdmins(opportunity.ownerUserId, admins), {
      type: 'OPPORTUNITY_WON_WITHOUT_PROJECT',
      opportunityId: opportunity.id,
      dueAt: opportunity.updatedAt,
      severity: NotificationSeverity.WARNING,
      title: 'Oportunidad ganada sin proyecto',
      message: opportunity.title,
    })
  }

  const staleOpportunities = await fastify.prisma.opportunity.findMany({
    where: {
      lostAt: null,
      project: null,
      ownerUserId: { not: null },
      OR: [
        { lastActivityDate: { lte: staleOpportunityCutoff } },
        { lastActivityDate: null, createdAt: { lte: staleOpportunityCutoff } },
      ],
    },
    select: { id: true, title: true, lastActivityDate: true, createdAt: true, ownerUserId: true },
    take: 200,
  })

  for (const opportunity of staleOpportunities) {
    currentIds.staleOpportunity.push(opportunity.id)
    await notifyRecipients(fastify, ownerOrAdmins(opportunity.ownerUserId, admins), {
      type: 'OPPORTUNITY_STALE',
      opportunityId: opportunity.id,
      dueAt: opportunity.lastActivityDate ?? opportunity.createdAt,
      severity: NotificationSeverity.WARNING,
      title: 'Oportunidad sin actividad reciente',
      message: opportunity.title,
    })
  }

  const activeProjects = await fastify.prisma.project.findMany({
    where: {
      status: ProjectStatus.ACTIVO,
      ownerUserId: { not: null },
    },
    select: {
      id: true,
      title: true,
      startedAt: true,
      ownerUserId: true,
      activities: {
        orderBy: { happenedAt: 'desc' },
        take: 1,
        select: { happenedAt: true },
      },
    },
    take: 200,
  })

  for (const project of activeProjects) {
    const latestActivityAt = project.activities[0]?.happenedAt ?? project.startedAt

    if (latestActivityAt.getTime() > staleProjectCutoff.getTime()) {
      continue
    }

    currentIds.staleProject.push(project.id)
    await notifyRecipients(fastify, ownerOrAdmins(project.ownerUserId, admins), {
      type: 'PROJECT_STALE',
      projectId: project.id,
      dueAt: latestActivityAt,
      severity: NotificationSeverity.WARNING,
      title: 'Proyecto activo sin actividad reciente',
      message: project.title,
    })
  }

  const opportunitiesMissingContact = await fastify.prisma.opportunity.findMany({
    where: {
      lostAt: null,
      project: null,
      contactId: null,
      contacts: { none: {} },
    },
    select: { id: true, title: true, createdAt: true, ownerUserId: true },
    take: 200,
  })

  for (const opportunity of opportunitiesMissingContact) {
    currentIds.opportunityMissingContact.push(opportunity.id)
    await notifyRecipients(fastify, ownerOrAdmins(opportunity.ownerUserId, admins), {
      type: 'OPPORTUNITY_MISSING_CONTACT',
      opportunityId: opportunity.id,
      dueAt: opportunity.createdAt,
      severity: NotificationSeverity.WARNING,
      title: 'Oportunidad sin contacto asignado',
      message: opportunity.title,
    })
  }

  const opportunitiesMissingOwner = await fastify.prisma.opportunity.findMany({
    where: {
      lostAt: null,
      project: null,
      ownerUserId: null,
    },
    select: { id: true, title: true, createdAt: true },
    take: 200,
  })

  for (const opportunity of opportunitiesMissingOwner) {
    currentIds.opportunityMissingOwner.push(opportunity.id)
    await notifyRecipients(fastify, admins, {
      type: 'OPPORTUNITY_MISSING_OWNER',
      opportunityId: opportunity.id,
      dueAt: opportunity.createdAt,
      severity: NotificationSeverity.WARNING,
      title: 'Oportunidad sin responsable HTS',
      message: opportunity.title,
    })
  }

  await resolveClearedNotifications(fastify, currentIds)
  await deleteDuplicateNotifications(fastify)
}

export const notificationRoutes: FastifyPluginAsync = async (fastify) => {
  fastify.get(
    '/notifications',
    {
      preHandler: fastify.authorize([Role.ADMIN, Role.USER, Role.BRANCH_MANAGER, Role.READ_ONLY]),
    },
    async (request, reply) => {
      const parsed = notificationQuerySchema.safeParse(request.query)

      if (!parsed.success) {
        return reply.code(400).send({
          message: 'Query inválida',
          issues: parsed.error.flatten(),
        })
      }

      const currentUser = await fastify.prisma.user.findUnique({
        where: { id: request.authUser.sub },
        select: { id: true, role: true, departmentId: true },
      })

      if (!currentUser) {
        return reply.code(401).send({ message: 'No autenticado' })
      }

      await ensureDerivedNotifications(fastify)

      const visibility = visibilityWhere(currentUser, parsed.data.scope)
      const statusFilter = parsed.data.unreadOnly
        ? { readAt: null, status: NotificationStatus.ACTIVE }
        : parsed.data.status
          ? { status: parsed.data.status }
          : {}

      const notifications = await fastify.prisma.notification.findMany({
        where: {
          ...visibility,
          ...statusFilter,
          ...(parsed.data.severity ? { severity: parsed.data.severity } : {}),
          ...(parsed.data.type ? { type: parsed.data.type } : {}),
        },
        orderBy: [
          { status: 'asc' },
          { severity: 'desc' },
          { dueAt: 'asc' },
          { createdAt: 'desc' },
        ],
        take: parsed.data.limit ?? 30,
        include: {
          user: { select: { id: true, fullName: true, email: true } },
          task: {
            select: {
              id: true,
              title: true,
              status: true,
              neededBy: true,
              priority: true,
            },
          },
          activity: {
            select: {
              id: true,
              subject: true,
              nextAction: true,
              nextActionDate: true,
              company: { select: { id: true, name: true } },
              contact: { select: { id: true, fullName: true } },
            },
          },
          department: { select: { id: true, name: true, key: true } },
          commitment: { select: { id: true, title: true, value: true, dueDate: true } },
          changeProposal: {
            select: {
              id: true,
              entityType: true,
              status: true,
              title: true,
              opportunityId: true,
              projectId: true,
              requesterUser: { select: { id: true, fullName: true, email: true } },
            },
          },
        },
      })

      const unreadCount = await fastify.prisma.notification.count({
        where: {
          ...visibility,
          readAt: null,
          status: NotificationStatus.ACTIVE,
        },
      })
      const activeCount = await fastify.prisma.notification.count({
        where: { ...visibility, status: NotificationStatus.ACTIVE },
      })
      const criticalCount = await fastify.prisma.notification.count({
        where: {
          ...visibility,
          status: NotificationStatus.ACTIVE,
          severity: NotificationSeverity.CRITICAL,
        },
      })

      return { notifications, unreadCount, activeCount, criticalCount }
    }
  )

  fastify.patch(
    '/notifications/read-all',
    {
      preHandler: fastify.authorize([Role.ADMIN, Role.USER, Role.BRANCH_MANAGER]),
    },
    async (request, reply) => {
      const currentUser = await fastify.prisma.user.findUnique({
        where: { id: request.authUser.sub },
        select: { id: true, role: true, departmentId: true },
      })

      if (!currentUser) {
        return reply.code(401).send({ message: 'No autenticado' })
      }

      await ensureDerivedNotifications(fastify)

      const result = await fastify.prisma.notification.updateMany({
        where: {
          ...visibilityWhere(currentUser, 'mine'),
          readAt: null,
          status: { not: NotificationStatus.RESOLVED },
        },
        data: { readAt: new Date() },
      })

      return { updatedCount: result.count }
    }
  )

  fastify.patch(
    '/notifications/:id/read',
    {
      preHandler: fastify.authorize([Role.ADMIN, Role.USER, Role.BRANCH_MANAGER]),
    },
    async (request, reply) => {
      const params = z.object({ id: z.string().min(1) }).safeParse(request.params)

      if (!params.success) {
        return reply.code(400).send({ message: 'Id inválido' })
      }

      const currentUser = await fastify.prisma.user.findUnique({
        where: { id: request.authUser.sub },
        select: { id: true, role: true, departmentId: true },
      })

      if (!currentUser) {
        return reply.code(401).send({ message: 'No autenticado' })
      }

      const notification = await fastify.prisma.notification.findFirst({
        where: {
          id: params.data.id,
          ...visibilityWhere(currentUser, currentUser.role === Role.ADMIN ? 'all' : 'mine'),
        },
      })

      if (!notification) {
        return reply.code(404).send({ message: 'Alerta no encontrada' })
      }

      const now = new Date()
      const updatedNotification = await fastify.prisma.notification.update({
        where: { id: notification.id },
        data: {
          readAt: now,
          ...(notification.type === 'TASK_ASSIGNED'
            ? { status: NotificationStatus.RESOLVED, resolvedAt: now }
            : {}),
        },
      })

      return { notification: updatedNotification }
    }
  )

  fastify.patch(
    '/notifications/:id/status',
    {
      preHandler: fastify.authorize([Role.ADMIN, Role.USER, Role.BRANCH_MANAGER]),
    },
    async (request, reply) => {
      const params = z.object({ id: z.string().min(1) }).safeParse(request.params)
      const parsed = notificationStatusBodySchema.safeParse(request.body)

      if (!params.success) {
        return reply.code(400).send({ message: 'Id inválido' })
      }

      if (!parsed.success) {
        return reply.code(400).send({
          message: 'Payload inválido',
          issues: parsed.error.flatten(),
        })
      }

      const currentUser = await fastify.prisma.user.findUnique({
        where: { id: request.authUser.sub },
        select: { id: true, role: true, departmentId: true },
      })

      if (!currentUser) {
        return reply.code(401).send({ message: 'No autenticado' })
      }

      const notification = await fastify.prisma.notification.findFirst({
        where: {
          id: params.data.id,
          ...visibilityWhere(currentUser, currentUser.role === Role.ADMIN ? 'all' : 'mine'),
        },
      })

      if (!notification) {
        return reply.code(404).send({ message: 'Alerta no encontrada' })
      }

      const now = new Date()
      const updatedNotification = await fastify.prisma.notification.update({
        where: { id: notification.id },
        data: {
          status: parsed.data.status,
          snoozedUntil:
            parsed.data.status === NotificationStatus.SNOOZED
              ? parsed.data.snoozedUntil
              : null,
          resolvedAt: parsed.data.status === NotificationStatus.RESOLVED ? now : null,
          ...(parsed.data.status === NotificationStatus.ACTIVE ? { readAt: null } : {}),
          ...(parsed.data.status === NotificationStatus.RESOLVED ? { readAt: now } : {}),
        },
      })

      return { notification: updatedNotification }
    }
  )
}
