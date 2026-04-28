import { Prisma, Priority, Role, OpportunityStage } from '@prisma/client'
import type { FastifyPluginAsync } from 'fastify'
import { z } from 'zod'
import {
  ensureCompanyExists,
  ensureContactMatchesCompany,
  mutationRoles,
  normalizeOptionalText,
  normalizeRequiredText,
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
})

const opportunityBodySchema = z.object({
  companyId: z.string().min(1),
  contactId: z.string().optional().nullable(),
  title: z.string().min(2),
  stage: z.nativeEnum(OpportunityStage),
  priority: z.nativeEnum(Priority).optional(),
  probability: z.coerce.number().int().min(0).max(100),
  potentialValue: z.coerce.number().positive(),
  nextAction: z.string().optional().nullable(),
  nextActionDate: z.coerce.date().optional().nullable(),
  notes: z.string().optional().nullable(),
  score: z.coerce.number().int().min(0).max(100).optional().nullable(),
})

function buildOpportunityData(input: z.infer<typeof opportunityBodySchema>) {
  return {
    companyId: input.companyId,
    contactId: input.contactId ?? null,
    title: normalizeRequiredText(input.title),
    stage: input.stage,
    priority: input.priority ?? Priority.MEDIA,
    probability: input.probability,
    potentialValue: toDecimal(input.potentialValue)!,
    weightedAmount: toWeightedAmount(input.potentialValue, input.probability)!,
    nextAction: normalizeOptionalText(input.nextAction),
    nextActionDate: input.nextActionDate ?? null,
    notes: normalizeOptionalText(input.notes),
    score: input.score ?? 0,
  }
}

export const opportunityRoutes: FastifyPluginAsync = async (fastify) => {
  fastify.get(
    '/opportunities',
    {
      preHandler: fastify.authorize([Role.ADMIN, Role.USER, Role.READ_ONLY]),
    },
    async (request, reply) => {
      const parsed = opportunityQuerySchema.safeParse(request.query)

      if (!parsed.success) {
        return reply.code(400).send({
          message: 'Query inválida',
          issues: parsed.error.flatten(),
        })
      }

      const { q, companyId, contactId, stage, priority } = parsed.data

      const opportunities = await fastify.prisma.opportunity.findMany({
        where: {
          ...(companyId ? { companyId } : {}),
          ...(contactId ? { contactId } : {}),
          ...(stage ? { stage } : {}),
          ...(priority ? { priority } : {}),
          ...(q
            ? {
                OR: [
                  { title: { contains: q, mode: 'insensitive' } },
                  { nextAction: { contains: q, mode: 'insensitive' } },
                  { notes: { contains: q, mode: 'insensitive' } },
                  { company: { name: { contains: q, mode: 'insensitive' } } },
                  { contact: { fullName: { contains: q, mode: 'insensitive' } } },
                ],
              }
            : {}),
        },
        orderBy: [{ updatedAt: 'desc' }, { title: 'asc' }],
        include: {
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
          _count: {
            select: {
              activities: true,
            },
          },
        },
      })

      return { opportunities }
    }
  )

  fastify.get(
    '/opportunities/:id',
    {
      preHandler: fastify.authorize([Role.ADMIN, Role.USER, Role.READ_ONLY]),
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
          activities: {
            orderBy: { happenedAt: 'desc' },
            take: 20,
          },
          _count: {
            select: {
              activities: true,
            },
          },
        },
      })

      if (!opportunity) {
        return reply.code(404).send({ message: 'Oportunidad no encontrada' })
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

      const company = await ensureCompanyExists(fastify, parsed.data.companyId)

      if (!company) {
        return reply.code(404).send({ message: 'Empresa no encontrada' })
      }

      if (parsed.data.contactId) {
        const contact = await ensureContactMatchesCompany(
          fastify,
          parsed.data.contactId,
          parsed.data.companyId
        )

        if (!contact) {
          return reply
            .code(400)
            .send({ message: 'El contacto no pertenece a la empresa seleccionada' })
        }
      }

      const data: Prisma.OpportunityUncheckedCreateInput = buildOpportunityData(parsed.data)
      const opportunity = await fastify.prisma.opportunity.create({
        data,
        include: {
          company: {
            select: { id: true, name: true },
          },
          contact: {
            select: { id: true, fullName: true },
          },
        },
      })

      await writeAuditLog(
        fastify,
        request.authUser.sub,
        'opportunity',
        opportunity.id,
        'CREATE',
        data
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

      const existingOpportunity = await fastify.prisma.opportunity.findUnique({
        where: { id: params.data.id },
      })

      if (!existingOpportunity) {
        return reply.code(404).send({ message: 'Oportunidad no encontrada' })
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

      if (nextContactId) {
        const contact = await ensureContactMatchesCompany(fastify, nextContactId, nextCompanyId)

        if (!contact) {
          return reply
            .code(400)
            .send({ message: 'El contacto no pertenece a la empresa seleccionada' })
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
        ...(parsed.data.contactId !== undefined ? { contactId: parsed.data.contactId ?? null } : {}),
        ...(parsed.data.title ? { title: normalizeRequiredText(parsed.data.title) } : {}),
        ...(parsed.data.stage ? { stage: parsed.data.stage } : {}),
        ...(parsed.data.priority ? { priority: parsed.data.priority } : {}),
        ...(parsed.data.probability !== undefined ? { probability: parsed.data.probability } : {}),
        ...(parsed.data.potentialValue !== undefined
          ? { potentialValue: toDecimal(parsed.data.potentialValue)! }
          : {}),
        weightedAmount: toWeightedAmount(nextPotentialValue, nextProbability)!,
        ...(parsed.data.nextAction !== undefined
          ? { nextAction: normalizeOptionalText(parsed.data.nextAction) }
          : {}),
        ...(parsed.data.nextActionDate !== undefined
          ? { nextActionDate: parsed.data.nextActionDate }
          : {}),
        ...(parsed.data.notes !== undefined ? { notes: normalizeOptionalText(parsed.data.notes) } : {}),
        ...(parsed.data.score !== undefined ? { score: parsed.data.score ?? 0 } : {}),
      }

      const opportunity = await fastify.prisma.opportunity.update({
        where: { id: params.data.id },
        data,
        include: {
          company: {
            select: { id: true, name: true },
          },
          contact: {
            select: { id: true, fullName: true },
          },
        },
      })

      await writeAuditLog(
        fastify,
        request.authUser.sub,
        'opportunity',
        opportunity.id,
        'UPDATE',
        data
      )

      return { opportunity }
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
        },
      })

      if (!opportunity) {
        return reply.code(404).send({ message: 'Oportunidad no encontrada' })
      }

      await fastify.prisma.opportunity.delete({
        where: { id: params.data.id },
      })

      await writeAuditLog(
        fastify,
        request.authUser.sub,
        'opportunity',
        opportunity.id,
        'DELETE',
        opportunity
      )

      return reply.code(204).send()
    }
  )
}
