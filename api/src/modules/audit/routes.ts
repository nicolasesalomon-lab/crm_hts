import { Role } from '@prisma/client'
import type { FastifyPluginAsync } from 'fastify'
import { z } from 'zod'

const auditQuerySchema = z.object({
  entityType: z.string().trim().optional(),
  action: z.string().trim().optional(),
  actorUserId: z.string().trim().optional(),
  limit: z.coerce.number().int().min(1).max(100).optional(),
})

export const auditRoutes: FastifyPluginAsync = async (fastify) => {
  fastify.get(
    '/audit-logs',
    {
      preHandler: fastify.authorize([Role.ADMIN]),
    },
    async (request, reply) => {
      const parsed = auditQuerySchema.safeParse(request.query)

      if (!parsed.success) {
        return reply.code(400).send({
          message: 'Query inválida',
          issues: parsed.error.flatten(),
        })
      }

      const { entityType, action, actorUserId, limit } = parsed.data

      const logs = await fastify.prisma.auditLog.findMany({
        where: {
          ...(entityType ? { entityType } : {}),
          ...(action ? { action } : {}),
          ...(actorUserId ? { actorUserId } : {}),
        },
        orderBy: { createdAt: 'desc' },
        take: limit ?? 50,
        include: {
          actor: {
            select: {
              id: true,
              email: true,
              fullName: true,
              role: true,
            },
          },
        },
      })

      return { logs }
    }
  )
}
