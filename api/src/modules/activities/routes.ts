import { ActivityType, Role } from '@prisma/client'
import type { FastifyPluginAsync } from 'fastify'
import { z } from 'zod'
import {
  ensureCompanyExists,
  ensureContactMatchesCompany,
  ensureOpportunityMatchesCompany,
  mutationRoles,
  normalizeOptionalText,
  normalizeRequiredText,
  syncActivitySnapshots,
  writeAuditLog,
} from '../crm/shared.js'

const activityQuerySchema = z.object({
  q: z.string().trim().optional(),
  companyId: z.string().trim().optional(),
  contactId: z.string().trim().optional(),
  opportunityId: z.string().trim().optional(),
  type: z.nativeEnum(ActivityType).optional(),
  from: z.coerce.date().optional(),
  to: z.coerce.date().optional(),
})

const activityBodySchema = z.object({
  companyId: z.string().min(1),
  contactId: z.string().optional().nullable(),
  opportunityId: z.string().optional().nullable(),
  type: z.nativeEnum(ActivityType),
  subject: z.string().min(2),
  notes: z.string().optional().nullable(),
  happenedAt: z.coerce.date(),
  nextAction: z.string().optional().nullable(),
  nextActionDate: z.coerce.date().optional().nullable(),
})

function buildActivityData(input: z.infer<typeof activityBodySchema>) {
  return {
    companyId: input.companyId,
    contactId: input.contactId ?? null,
    opportunityId: input.opportunityId ?? null,
    type: input.type,
    subject: normalizeRequiredText(input.subject),
    notes: normalizeOptionalText(input.notes),
    happenedAt: input.happenedAt,
    nextAction: normalizeOptionalText(input.nextAction),
    nextActionDate: input.nextActionDate ?? null,
  }
}

async function validateActivityRelations(
  fastify: Parameters<FastifyPluginAsync>[0],
  input: z.infer<typeof activityBodySchema>
) {
  const company = await ensureCompanyExists(fastify, input.companyId)

  if (!company) {
    return { ok: false as const, message: 'Empresa no encontrada' }
  }

  if (input.contactId) {
    const contact = await ensureContactMatchesCompany(fastify, input.contactId, input.companyId)

    if (!contact) {
      return {
        ok: false as const,
        message: 'El contacto no pertenece a la empresa seleccionada',
      }
    }
  }

  if (input.opportunityId) {
    const opportunity = await ensureOpportunityMatchesCompany(
      fastify,
      input.opportunityId,
      input.companyId
    )

    if (!opportunity) {
      return {
        ok: false as const,
        message: 'La oportunidad no pertenece a la empresa seleccionada',
      }
    }

    if (input.contactId && opportunity.contactId && opportunity.contactId !== input.contactId) {
      return {
        ok: false as const,
        message: 'La oportunidad no corresponde al contacto indicado',
      }
    }
  }

  return { ok: true as const }
}

export const activityRoutes: FastifyPluginAsync = async (fastify) => {
  fastify.get(
    '/activities',
    {
      preHandler: fastify.authorize([Role.ADMIN, Role.USER, Role.READ_ONLY]),
    },
    async (request, reply) => {
      const parsed = activityQuerySchema.safeParse(request.query)

      if (!parsed.success) {
        return reply.code(400).send({
          message: 'Query inválida',
          issues: parsed.error.flatten(),
        })
      }

      const { q, companyId, contactId, opportunityId, type, from, to } = parsed.data

      const activities = await fastify.prisma.activity.findMany({
        where: {
          ...(companyId ? { companyId } : {}),
          ...(contactId ? { contactId } : {}),
          ...(opportunityId ? { opportunityId } : {}),
          ...(type ? { type } : {}),
          ...(from || to
            ? {
                happenedAt: {
                  ...(from ? { gte: from } : {}),
                  ...(to ? { lte: to } : {}),
                },
              }
            : {}),
          ...(q
            ? {
                OR: [
                  { subject: { contains: q, mode: 'insensitive' } },
                  { notes: { contains: q, mode: 'insensitive' } },
                  { nextAction: { contains: q, mode: 'insensitive' } },
                  { company: { name: { contains: q, mode: 'insensitive' } } },
                  { contact: { fullName: { contains: q, mode: 'insensitive' } } },
                  { opportunity: { title: { contains: q, mode: 'insensitive' } } },
                ],
              }
            : {}),
        },
        orderBy: [{ happenedAt: 'desc' }, { updatedAt: 'desc' }],
        include: {
          company: {
            select: { id: true, name: true },
          },
          contact: {
            select: { id: true, fullName: true },
          },
          opportunity: {
            select: { id: true, title: true },
          },
        },
      })

      return { activities }
    }
  )

  fastify.get(
    '/activities/:id',
    {
      preHandler: fastify.authorize([Role.ADMIN, Role.USER, Role.READ_ONLY]),
    },
    async (request, reply) => {
      const params = z.object({ id: z.string().min(1) }).safeParse(request.params)

      if (!params.success) {
        return reply.code(400).send({ message: 'Id inválido' })
      }

      const activity = await fastify.prisma.activity.findUnique({
        where: { id: params.data.id },
        include: {
          company: true,
          contact: true,
          opportunity: true,
        },
      })

      if (!activity) {
        return reply.code(404).send({ message: 'Actividad no encontrada' })
      }

      return { activity }
    }
  )

  fastify.post(
    '/activities',
    {
      preHandler: fastify.authorize(mutationRoles),
    },
    async (request, reply) => {
      const parsed = activityBodySchema.safeParse(request.body)

      if (!parsed.success) {
        return reply.code(400).send({
          message: 'Payload inválido',
          issues: parsed.error.flatten(),
        })
      }

      const validation = await validateActivityRelations(fastify, parsed.data)

      if (!validation.ok) {
        return reply.code(400).send({ message: validation.message })
      }

      const data = buildActivityData(parsed.data)
      const activity = await fastify.prisma.activity.create({
        data,
        include: {
          company: {
            select: { id: true, name: true },
          },
          contact: {
            select: { id: true, fullName: true },
          },
          opportunity: {
            select: { id: true, title: true },
          },
        },
      })

      await syncActivitySnapshots(fastify, {
        contactId: activity.contactId,
        opportunityId: activity.opportunityId,
      })

      await writeAuditLog(fastify, request.authUser.sub, 'activity', activity.id, 'CREATE', data)

      return reply.code(201).send({ activity })
    }
  )

  fastify.patch(
    '/activities/:id',
    {
      preHandler: fastify.authorize(mutationRoles),
    },
    async (request, reply) => {
      const params = z.object({ id: z.string().min(1) }).safeParse(request.params)
      const parsed = activityBodySchema.partial().safeParse(request.body)

      if (!params.success) {
        return reply.code(400).send({ message: 'Id inválido' })
      }

      if (!parsed.success) {
        return reply.code(400).send({
          message: 'Payload inválido',
          issues: parsed.error.flatten(),
        })
      }

      const existingActivity = await fastify.prisma.activity.findUnique({
        where: { id: params.data.id },
      })

      if (!existingActivity) {
        return reply.code(404).send({ message: 'Actividad no encontrada' })
      }

      const mergedInput: z.infer<typeof activityBodySchema> = {
        companyId: parsed.data.companyId ?? existingActivity.companyId,
        contactId:
          parsed.data.contactId !== undefined ? parsed.data.contactId : existingActivity.contactId,
        opportunityId:
          parsed.data.opportunityId !== undefined
            ? parsed.data.opportunityId
            : existingActivity.opportunityId,
        type: parsed.data.type ?? existingActivity.type,
        subject: parsed.data.subject ?? existingActivity.subject,
        notes: parsed.data.notes !== undefined ? parsed.data.notes : existingActivity.notes,
        happenedAt: parsed.data.happenedAt ?? existingActivity.happenedAt,
        nextAction:
          parsed.data.nextAction !== undefined
            ? parsed.data.nextAction
            : existingActivity.nextAction,
        nextActionDate:
          parsed.data.nextActionDate !== undefined
            ? parsed.data.nextActionDate
            : existingActivity.nextActionDate,
      }

      const validation = await validateActivityRelations(fastify, mergedInput)

      if (!validation.ok) {
        return reply.code(400).send({ message: validation.message })
      }

      const data = {
        ...(parsed.data.companyId ? { companyId: parsed.data.companyId } : {}),
        ...(parsed.data.contactId !== undefined ? { contactId: parsed.data.contactId ?? null } : {}),
        ...(parsed.data.opportunityId !== undefined
          ? { opportunityId: parsed.data.opportunityId ?? null }
          : {}),
        ...(parsed.data.type ? { type: parsed.data.type } : {}),
        ...(parsed.data.subject ? { subject: normalizeRequiredText(parsed.data.subject) } : {}),
        ...(parsed.data.notes !== undefined ? { notes: normalizeOptionalText(parsed.data.notes) } : {}),
        ...(parsed.data.happenedAt ? { happenedAt: parsed.data.happenedAt } : {}),
        ...(parsed.data.nextAction !== undefined
          ? { nextAction: normalizeOptionalText(parsed.data.nextAction) }
          : {}),
        ...(parsed.data.nextActionDate !== undefined
          ? { nextActionDate: parsed.data.nextActionDate }
          : {}),
      }

      const previousLinks = {
        contactId: existingActivity.contactId,
        opportunityId: existingActivity.opportunityId,
      }

      const activity = await fastify.prisma.activity.update({
        where: { id: params.data.id },
        data,
        include: {
          company: {
            select: { id: true, name: true },
          },
          contact: {
            select: { id: true, fullName: true },
          },
          opportunity: {
            select: { id: true, title: true },
          },
        },
      })

      await syncActivitySnapshots(fastify, {
        contactId: previousLinks.contactId,
        opportunityId: previousLinks.opportunityId,
      })
      await syncActivitySnapshots(fastify, {
        contactId: activity.contactId,
        opportunityId: activity.opportunityId,
      })

      await writeAuditLog(fastify, request.authUser.sub, 'activity', activity.id, 'UPDATE', data)

      return { activity }
    }
  )

  fastify.delete(
    '/activities/:id',
    {
      preHandler: fastify.authorize(mutationRoles),
    },
    async (request, reply) => {
      const params = z.object({ id: z.string().min(1) }).safeParse(request.params)

      if (!params.success) {
        return reply.code(400).send({ message: 'Id inválido' })
      }

      const activity = await fastify.prisma.activity.findUnique({
        where: { id: params.data.id },
        select: {
          id: true,
          subject: true,
          contactId: true,
          opportunityId: true,
        },
      })

      if (!activity) {
        return reply.code(404).send({ message: 'Actividad no encontrada' })
      }

      await fastify.prisma.activity.delete({
        where: { id: params.data.id },
      })

      await syncActivitySnapshots(fastify, {
        contactId: activity.contactId,
        opportunityId: activity.opportunityId,
      })

      await writeAuditLog(
        fastify,
        request.authUser.sub,
        'activity',
        activity.id,
        'DELETE',
        activity
      )

      return reply.code(204).send()
    }
  )
}
