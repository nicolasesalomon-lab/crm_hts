import { Prisma, Role } from '@prisma/client'
import type { FastifyInstance } from 'fastify'

export const mutationRoles = [Role.ADMIN, Role.USER]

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
  }
) {
  const { contactId, opportunityId } = params

  if (contactId) {
    const latestContactActivity = await fastify.prisma.activity.findFirst({
      where: { contactId },
      orderBy: { happenedAt: 'desc' },
      select: { happenedAt: true },
    })

    await fastify.prisma.contact.update({
      where: { id: contactId },
      data: {
        lastActivityDate: latestContactActivity?.happenedAt ?? null,
      },
    })
  }

  if (opportunityId) {
    const latestOpportunityActivity = await fastify.prisma.activity.findFirst({
      where: { opportunityId },
      orderBy: { happenedAt: 'desc' },
      select: { happenedAt: true },
    })

    await fastify.prisma.opportunity.update({
      where: { id: opportunityId },
      data: {
        lastActivityDate: latestOpportunityActivity?.happenedAt ?? null,
      },
    })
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
    },
  })
}
