import { Role } from '@prisma/client'
import type { FastifyPluginAsync } from 'fastify'
import { z } from 'zod'
import {
  mutationRoles,
  normalizeOptionalText,
  normalizeRequiredText,
  writeAuditLog,
} from '../crm/shared.js'

const companyQuerySchema = z.object({
  q: z.string().trim().optional(),
})

const companyBodySchema = z.object({
  name: z.string().min(2),
  segment: z.string().optional().nullable(),
  city: z.string().optional().nullable(),
  solutionLine: z.string().optional().nullable(),
  notes: z.string().optional().nullable(),
})

function buildCompanyData(input: z.infer<typeof companyBodySchema>) {
  return {
    name: normalizeRequiredText(input.name),
    segment: normalizeOptionalText(input.segment),
    city: normalizeOptionalText(input.city),
    solutionLine: normalizeOptionalText(input.solutionLine),
    notes: normalizeOptionalText(input.notes),
  }
}

export const companyRoutes: FastifyPluginAsync = async (fastify) => {
  fastify.get(
    '/companies',
    {
      preHandler: fastify.authorize([Role.ADMIN, Role.USER, Role.READ_ONLY]),
    },
    async (request, reply) => {
      const parsed = companyQuerySchema.safeParse(request.query)

      if (!parsed.success) {
        return reply.code(400).send({
          message: 'Query inválida',
          issues: parsed.error.flatten(),
        })
      }

      const q = parsed.data.q?.toLowerCase()

      const companies = await fastify.prisma.company.findMany({
        where: q
          ? {
              OR: [
                { name: { contains: q, mode: 'insensitive' } },
                { segment: { contains: q, mode: 'insensitive' } },
                { city: { contains: q, mode: 'insensitive' } },
                { solutionLine: { contains: q, mode: 'insensitive' } },
              ],
            }
          : undefined,
        orderBy: { name: 'asc' },
        include: {
          _count: {
            select: {
              contacts: true,
              opportunities: true,
              activities: true,
            },
          },
        },
      })

      return { companies }
    }
  )

  fastify.get(
    '/companies/:id',
    {
      preHandler: fastify.authorize([Role.ADMIN, Role.USER, Role.READ_ONLY]),
    },
    async (request, reply) => {
      const params = z.object({ id: z.string().min(1) }).safeParse(request.params)

      if (!params.success) {
        return reply.code(400).send({ message: 'Id inválido' })
      }

      const company = await fastify.prisma.company.findUnique({
        where: { id: params.data.id },
        include: {
          contacts: {
            orderBy: { fullName: 'asc' },
          },
          opportunities: {
            orderBy: { updatedAt: 'desc' },
          },
          activities: {
            orderBy: { happenedAt: 'desc' },
            take: 20,
          },
          _count: {
            select: {
              contacts: true,
              opportunities: true,
              activities: true,
            },
          },
        },
      })

      if (!company) {
        return reply.code(404).send({ message: 'Empresa no encontrada' })
      }

      return { company }
    }
  )

  fastify.post(
    '/companies',
    {
      preHandler: fastify.authorize(mutationRoles),
    },
    async (request, reply) => {
      const parsed = companyBodySchema.safeParse(request.body)

      if (!parsed.success) {
        return reply.code(400).send({
          message: 'Payload inválido',
          issues: parsed.error.flatten(),
        })
      }

      const data = buildCompanyData(parsed.data)
      const existingCompany = await fastify.prisma.company.findFirst({
        where: {
          name: {
            equals: data.name,
            mode: 'insensitive',
          },
        },
        select: { id: true },
      })

      if (existingCompany) {
        return reply.code(409).send({ message: 'Ya existe una empresa con ese nombre' })
      }

      const company = await fastify.prisma.company.create({
        data,
      })

      await writeAuditLog(fastify, request.authUser.sub, 'company', company.id, 'CREATE', data)

      return reply.code(201).send({ company })
    }
  )

  fastify.patch(
    '/companies/:id',
    {
      preHandler: fastify.authorize(mutationRoles),
    },
    async (request, reply) => {
      const params = z.object({ id: z.string().min(1) }).safeParse(request.params)
      const parsed = companyBodySchema.partial().safeParse(request.body)

      if (!params.success) {
        return reply.code(400).send({ message: 'Id inválido' })
      }

      if (!parsed.success) {
        return reply.code(400).send({
          message: 'Payload inválido',
          issues: parsed.error.flatten(),
        })
      }

      const existingCompany = await fastify.prisma.company.findUnique({
        where: { id: params.data.id },
      })

      if (!existingCompany) {
        return reply.code(404).send({ message: 'Empresa no encontrada' })
      }

      const data = {
        ...(parsed.data.name ? { name: normalizeRequiredText(parsed.data.name) } : {}),
        ...(parsed.data.segment !== undefined
          ? { segment: normalizeOptionalText(parsed.data.segment) }
          : {}),
        ...(parsed.data.city !== undefined ? { city: normalizeOptionalText(parsed.data.city) } : {}),
        ...(parsed.data.solutionLine !== undefined
          ? { solutionLine: normalizeOptionalText(parsed.data.solutionLine) }
          : {}),
        ...(parsed.data.notes !== undefined ? { notes: normalizeOptionalText(parsed.data.notes) } : {}),
      }

      if (data.name) {
        const duplicate = await fastify.prisma.company.findFirst({
          where: {
            id: { not: params.data.id },
            name: {
              equals: data.name,
              mode: 'insensitive',
            },
          },
          select: { id: true },
        })

        if (duplicate) {
          return reply.code(409).send({ message: 'Ya existe una empresa con ese nombre' })
        }
      }

      const company = await fastify.prisma.company.update({
        where: { id: params.data.id },
        data,
      })

      await writeAuditLog(fastify, request.authUser.sub, 'company', company.id, 'UPDATE', data)

      return { company }
    }
  )

  fastify.delete(
    '/companies/:id',
    {
      preHandler: fastify.authorize(mutationRoles),
    },
    async (request, reply) => {
      const params = z.object({ id: z.string().min(1) }).safeParse(request.params)

      if (!params.success) {
        return reply.code(400).send({ message: 'Id inválido' })
      }

      const company = await fastify.prisma.company.findUnique({
        where: { id: params.data.id },
        select: { id: true, name: true },
      })

      if (!company) {
        return reply.code(404).send({ message: 'Empresa no encontrada' })
      }

      await fastify.prisma.company.delete({
        where: { id: params.data.id },
      })

      await writeAuditLog(
        fastify,
        request.authUser.sub,
        'company',
        company.id,
        'DELETE',
        company
      )

      return reply.code(204).send()
    }
  )
}
