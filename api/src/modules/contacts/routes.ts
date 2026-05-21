import { Priority, Role, OpportunityStage } from '@prisma/client'
import type { FastifyInstance, FastifyPluginAsync } from 'fastify'
import { z } from 'zod'
import {
  activeOpportunityStages,
  ensureCompanyExists,
  isActivePipelineStage,
  mutationRoles,
  normalizeLocationText,
  normalizeOptionalText,
  normalizeRequiredText,
  toDecimal,
  toWeightedAmount,
  writeAuditLog,
} from '../crm/shared.js'

const CONTACT_STAGES = ['PROSPECTO', 'CONTACTADO', 'NEGOCIACION', 'CERRADO'] as const
const activeLeadStageSchema = z
  .nativeEnum(OpportunityStage)
  .refine(isActivePipelineStage, {
    message: `Etapa comercial no válida. Usá una de estas etapas: ${activeOpportunityStages.join(', ')}.`,
  })

const contactQuerySchema = z.object({
  q: z.string().trim().optional(),
  companyId: z.string().trim().optional(),
  priority: z.nativeEnum(Priority).optional(),
  leadStage: activeLeadStageSchema.optional(),
  stage: z.enum(CONTACT_STAGES).optional(),
})

const contactBodyBaseSchema = z.object({
  companyId: z.string().min(1),
  fullName: z.string().min(2),
  stage: z.enum(CONTACT_STAGES).optional(),
  position: z.coerce.number().int().min(0).optional().nullable(),
  title: z.string().optional().nullable(),
  channel: z.string().optional().nullable(),
  email: z.string().email().optional().nullable().or(z.literal('')),
  phone: z.string().optional().nullable(),
  city: z.string().optional().nullable(),
  priority: z.nativeEnum(Priority).optional(),
  nextAction: z.string().optional().nullable(),
  nextActionDate: z.coerce.date().optional().nullable(),
  ownerName: z.string().optional().nullable(),
  potentialValue: z.coerce.number().optional().nullable(),
  probability: z.coerce.number().int().min(0).max(100).optional().nullable(),
  notes: z.string().optional().nullable(),
})

function hasContactChannel(input: { email?: string | null; phone?: string | null }) {
  return Boolean(input.email?.trim() || input.phone?.trim())
}

const contactBodySchema = contactBodyBaseSchema.superRefine((input, context) => {
  if (!hasContactChannel(input)) {
    context.addIssue({
      code: 'custom',
      path: ['email'],
      message: 'Completá email o teléfono: al menos uno es obligatorio',
    })
  }
})
const contactPatchSchema = contactBodyBaseSchema.partial()

function buildContactData(input: z.infer<typeof contactBodySchema>) {
  const weightedAmount = toWeightedAmount(input.potentialValue, input.probability)

  return {
    companyId: input.companyId,
    fullName: normalizeRequiredText(input.fullName),
    stage: input.stage ?? 'PROSPECTO',
    title: normalizeOptionalText(input.title),
    channel: normalizeOptionalText(input.channel),
    email: normalizeOptionalText(input.email),
    phone: normalizeOptionalText(input.phone),
    city: normalizeLocationText(input.city),
    priority: input.priority ?? Priority.MEDIA,
    nextAction: normalizeOptionalText(input.nextAction),
    nextActionDate: input.nextActionDate ?? null,
    ownerName: normalizeOptionalText(input.ownerName),
    potentialValue: toDecimal(input.potentialValue),
    probability: input.probability ?? null,
    weightedAmount,
    notes: normalizeOptionalText(input.notes),
  }
}

async function getNextPositionForStage(
  fastify: FastifyInstance,
  stage: (typeof CONTACT_STAGES)[number]
) {
  const lastContact = await fastify.prisma.contact.findFirst({
    where: { stage },
    orderBy: { position: 'desc' },
    select: { position: true },
  })

  return (lastContact?.position ?? -1) + 1
}

async function normalizeStagePositions(
  fastify: FastifyInstance,
  stage: (typeof CONTACT_STAGES)[number]
) {
  const contacts = await fastify.prisma.contact.findMany({
    where: { stage },
    orderBy: [{ position: 'asc' }, { updatedAt: 'asc' }, { fullName: 'asc' }],
    select: { id: true, position: true },
  })

  await fastify.prisma.$transaction(
    contacts.map((contact, index) =>
      fastify.prisma.contact.update({
        where: { id: contact.id },
        data: { position: index },
      })
    )
  )
}

async function moveContactToStageAndPosition(
  fastify: FastifyInstance,
  params: {
    contactId: string
    fromStage: (typeof CONTACT_STAGES)[number]
    toStage: (typeof CONTACT_STAGES)[number]
    targetPosition: number
  }
) {
  const { contactId, fromStage, toStage, targetPosition } = params
  const stageContacts = await fastify.prisma.contact.findMany({
    where: {
      stage: toStage,
      id: {
        not: contactId,
      },
    },
    orderBy: [{ position: 'asc' }, { updatedAt: 'asc' }, { fullName: 'asc' }],
    select: { id: true },
  })

  const clampedPosition = Math.max(0, Math.min(targetPosition, stageContacts.length))
  const orderedIds = [...stageContacts.map((contact) => contact.id)]
  orderedIds.splice(clampedPosition, 0, contactId)

  await fastify.prisma.$transaction(async (tx) => {
    await tx.contact.update({
      where: { id: contactId },
      data: {
        stage: toStage,
        position: clampedPosition,
      },
    })

    for (const [index, id] of orderedIds.entries()) {
      await tx.contact.update({
        where: { id },
        data: { position: index },
      })
    }
  })

  if (fromStage !== toStage) {
    await normalizeStagePositions(fastify, fromStage)
  }
}

export const contactRoutes: FastifyPluginAsync = async (fastify) => {
  fastify.get(
    '/contacts',
    {
      preHandler: fastify.authorize([Role.ADMIN, Role.USER, Role.BRANCH_MANAGER, Role.READ_ONLY]),
    },
    async (request, reply) => {
      const parsed = contactQuerySchema.safeParse(request.query)

      if (!parsed.success) {
        return reply.code(400).send({
          message: 'Query inválida',
          issues: parsed.error.flatten(),
        })
      }

      const { q, companyId, priority, leadStage, stage } = parsed.data

      const contacts = await fastify.prisma.contact.findMany({
        where: {
          ...(companyId ? { companyId } : {}),
          ...(priority ? { priority } : {}),
          ...(leadStage ? { company: { leadStage } } : {}),
          ...(stage ? { stage } : {}),
          ...(q
            ? {
                OR: [
                  { fullName: { contains: q, mode: 'insensitive' } },
                  { title: { contains: q, mode: 'insensitive' } },
                  { email: { contains: q, mode: 'insensitive' } },
                  { phone: { contains: q, mode: 'insensitive' } },
                  { company: { name: { contains: q, mode: 'insensitive' } } },
                ],
              }
            : {}),
        },
        orderBy: [{ updatedAt: 'desc' }, { fullName: 'asc' }],
        include: {
          company: {
            select: {
              id: true,
              name: true,
            },
          },
          _count: {
            select: {
              opportunities: true,
              activities: true,
            },
          },
        },
      })

      return { contacts }
    }
  )

  fastify.get(
    '/contacts/:id',
    {
      preHandler: fastify.authorize([Role.ADMIN, Role.USER, Role.BRANCH_MANAGER, Role.READ_ONLY]),
    },
    async (request, reply) => {
      const params = z.object({ id: z.string().min(1) }).safeParse(request.params)

      if (!params.success) {
        return reply.code(400).send({ message: 'Id inválido' })
      }

      const contact = await fastify.prisma.contact.findUnique({
        where: { id: params.data.id },
        include: {
          company: true,
          opportunities: {
            orderBy: { updatedAt: 'desc' },
          },
          activities: {
            orderBy: { happenedAt: 'desc' },
            take: 20,
          },
          _count: {
            select: {
              opportunities: true,
              activities: true,
            },
          },
        },
      })

      if (!contact) {
        return reply.code(404).send({ message: 'Contacto no encontrado' })
      }

      return { contact }
    }
  )

  fastify.post(
    '/contacts',
    {
      preHandler: fastify.authorize(mutationRoles),
    },
    async (request, reply) => {
      const parsed = contactBodySchema.safeParse(request.body)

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

      const data = buildContactData(parsed.data)
      const position = parsed.data.position ?? (await getNextPositionForStage(fastify, data.stage))
      const contact = await fastify.prisma.contact.create({
        data: {
          ...data,
          position,
        },
        include: {
          company: {
            select: {
              id: true,
              name: true,
            },
          },
        },
      })

      await writeAuditLog(fastify, request.authUser.sub, 'contact', contact.id, 'CREATE', data)

      return reply.code(201).send({ contact })
    }
  )

  fastify.patch(
    '/contacts/:id',
    {
      preHandler: fastify.authorize(mutationRoles),
    },
    async (request, reply) => {
      const params = z.object({ id: z.string().min(1) }).safeParse(request.params)
      const parsed = contactPatchSchema.safeParse(request.body)

      if (!params.success) {
        return reply.code(400).send({ message: 'Id inválido' })
      }

      if (!parsed.success) {
        return reply.code(400).send({
          message: 'Payload inválido',
          issues: parsed.error.flatten(),
        })
      }

      const existingContact = await fastify.prisma.contact.findUnique({
        where: { id: params.data.id },
      })

      if (!existingContact) {
        return reply.code(404).send({ message: 'Contacto no encontrado' })
      }

      if (parsed.data.companyId) {
        const company = await ensureCompanyExists(fastify, parsed.data.companyId)

        if (!company) {
          return reply.code(404).send({ message: 'Empresa no encontrada' })
        }
      }

      const nextEmail =
        parsed.data.email !== undefined ? normalizeOptionalText(parsed.data.email) : existingContact.email
      const nextPhone =
        parsed.data.phone !== undefined ? normalizeOptionalText(parsed.data.phone) : existingContact.phone

      if (!hasContactChannel({ email: nextEmail, phone: nextPhone })) {
        return reply.code(400).send({
          message: 'Payload inválido',
          issues: {
            fieldErrors: {
              email: ['Completá email o teléfono: al menos uno es obligatorio'],
            },
            formErrors: [],
          },
        })
      }

      const nextPotentialValue =
        parsed.data.potentialValue !== undefined
          ? parsed.data.potentialValue
          : existingContact.potentialValue?.toNumber() ?? null
      const nextProbability =
        parsed.data.probability !== undefined ? parsed.data.probability : existingContact.probability

      const nextStage = parsed.data.stage ?? existingContact.stage
      const data = {
        ...(parsed.data.companyId ? { companyId: parsed.data.companyId } : {}),
        ...(parsed.data.fullName ? { fullName: normalizeRequiredText(parsed.data.fullName) } : {}),
        ...(parsed.data.stage !== undefined ? { stage: parsed.data.stage } : {}),
        ...(parsed.data.title !== undefined ? { title: normalizeOptionalText(parsed.data.title) } : {}),
        ...(parsed.data.channel !== undefined
          ? { channel: normalizeOptionalText(parsed.data.channel) }
          : {}),
        ...(parsed.data.email !== undefined ? { email: normalizeOptionalText(parsed.data.email) } : {}),
        ...(parsed.data.phone !== undefined ? { phone: normalizeOptionalText(parsed.data.phone) } : {}),
        ...(parsed.data.city !== undefined ? { city: normalizeLocationText(parsed.data.city) } : {}),
        ...(parsed.data.priority !== undefined ? { priority: parsed.data.priority } : {}),
        ...(parsed.data.nextAction !== undefined
          ? { nextAction: normalizeOptionalText(parsed.data.nextAction) }
          : {}),
        ...(parsed.data.nextActionDate !== undefined
          ? { nextActionDate: parsed.data.nextActionDate }
          : {}),
        ...(parsed.data.ownerName !== undefined
          ? { ownerName: normalizeOptionalText(parsed.data.ownerName) }
          : {}),
        ...(parsed.data.potentialValue !== undefined
          ? { potentialValue: toDecimal(parsed.data.potentialValue) }
          : {}),
        ...(parsed.data.probability !== undefined ? { probability: parsed.data.probability } : {}),
        weightedAmount: toWeightedAmount(nextPotentialValue, nextProbability),
        ...(parsed.data.notes !== undefined ? { notes: normalizeOptionalText(parsed.data.notes) } : {}),
      }

      const hasOrderingChange =
        parsed.data.position !== undefined || (parsed.data.stage !== undefined && parsed.data.stage !== existingContact.stage)

      if (hasOrderingChange) {
        const targetPosition =
          parsed.data.position ??
          (parsed.data.stage !== undefined && parsed.data.stage !== existingContact.stage
            ? await getNextPositionForStage(fastify, nextStage)
            : existingContact.position)

        await fastify.prisma.contact.update({
          where: { id: params.data.id },
          data: {
            ...data,
          },
        })

        await moveContactToStageAndPosition(fastify, {
          contactId: params.data.id,
          fromStage: existingContact.stage,
          toStage: nextStage,
          targetPosition,
        })
      } else {
        await fastify.prisma.contact.update({
          where: { id: params.data.id },
          data,
        })
      }

      const contact = await fastify.prisma.contact.findUnique({
        where: { id: params.data.id },
        include: {
          company: {
            select: {
              id: true,
              name: true,
            },
          },
        },
      })

      if (!contact) {
        return reply.code(404).send({ message: 'Contacto no encontrado' })
      }

      await writeAuditLog(fastify, request.authUser.sub, 'contact', contact.id, 'UPDATE', data)

      return { contact }
    }
  )

  fastify.delete(
    '/contacts/:id',
    {
      preHandler: fastify.authorize(mutationRoles),
    },
    async (request, reply) => {
      const params = z.object({ id: z.string().min(1) }).safeParse(request.params)

      if (!params.success) {
        return reply.code(400).send({ message: 'Id inválido' })
      }

      const contact = await fastify.prisma.contact.findUnique({
        where: { id: params.data.id },
        select: {
          id: true,
          fullName: true,
          companyId: true,
        },
      })

      if (!contact) {
        return reply.code(404).send({ message: 'Contacto no encontrado' })
      }

      await fastify.prisma.contact.delete({
        where: { id: params.data.id },
      })

      await writeAuditLog(
        fastify,
        request.authUser.sub,
        'contact',
        contact.id,
        'DELETE',
        contact
      )

      return reply.code(204).send()
    }
  )
}
