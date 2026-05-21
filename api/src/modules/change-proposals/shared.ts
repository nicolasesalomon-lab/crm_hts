import {
  ChangeProposalEntityType,
  NotificationSeverity,
  NotificationStatus,
  Prisma,
} from '@prisma/client'
import type { FastifyInstance } from 'fastify'

export function toJsonValue(value: unknown): Prisma.InputJsonValue {
  return JSON.parse(JSON.stringify(value)) as Prisma.InputJsonValue
}

export function buildDiffPayload(
  beforePayload: Record<string, unknown>,
  afterPayload: Record<string, unknown>
) {
  const keys = Array.from(
    new Set([...Object.keys(beforePayload), ...Object.keys(afterPayload)])
  ).sort()
  const changes = keys
    .filter((key) => JSON.stringify(beforePayload[key] ?? null) !== JSON.stringify(afterPayload[key] ?? null))
    .map((field) => ({
      field,
      before: beforePayload[field] ?? null,
      after: afterPayload[field] ?? null,
    }))

  return { changes }
}

export async function createChangeProposalNotification(
  fastify: FastifyInstance,
  input: {
    changeProposalId: string
    entityType: ChangeProposalEntityType
    reviewerUserId: string | null
    requesterName: string
    entityTitle: string
    opportunityId?: string | null
    projectId?: string | null
  }
) {
  if (!input.reviewerUserId) {
    return
  }

  await fastify.prisma.notification.create({
    data: {
      type: 'CHANGE_PROPOSAL',
      userId: input.reviewerUserId,
      changeProposalId: input.changeProposalId,
      opportunityId: input.opportunityId ?? null,
      projectId: input.projectId ?? null,
      severity: NotificationSeverity.WARNING,
      status: NotificationStatus.ACTIVE,
      title:
        input.entityType === ChangeProposalEntityType.OPPORTUNITY
          ? 'Propuesta de cambio en oportunidad'
          : 'Propuesta de cambio en proyecto',
      message: `${input.requesterName} propuso cambios en "${input.entityTitle}". Revisá el antes/después para aprobar o rechazar.`,
    },
  })
}

export async function resolveChangeProposalNotifications(
  fastify: FastifyInstance,
  changeProposalId: string
) {
  const now = new Date()

  await fastify.prisma.notification.updateMany({
    where: {
      changeProposalId,
      status: { not: NotificationStatus.RESOLVED },
    },
    data: {
      status: NotificationStatus.RESOLVED,
      readAt: now,
      resolvedAt: now,
    },
  })
}
