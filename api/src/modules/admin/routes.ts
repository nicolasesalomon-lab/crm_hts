import { Role } from '@prisma/client'
import type { FastifyPluginAsync } from 'fastify'
import { z } from 'zod'

const statsQuerySchema = z.object({
  days: z.coerce.number().int().min(3).max(30).optional(),
})

function startOfDay(date: Date) {
  const next = new Date(date)
  next.setHours(0, 0, 0, 0)
  return next
}

export const adminRoutes: FastifyPluginAsync = async (fastify) => {
  fastify.get(
    '/admin/stats',
    {
      preHandler: fastify.authorize([Role.ADMIN]),
    },
    async (request, reply) => {
      const parsed = statsQuerySchema.safeParse(request.query)

      if (!parsed.success) {
        return reply.code(400).send({
          message: 'Query inválida',
          issues: parsed.error.flatten(),
        })
      }

      const days = parsed.data.days ?? 7
      const today = startOfDay(new Date())
      const from = new Date(today)
      from.setDate(from.getDate() - (days - 1))

      const [totalUsers, activeUsers, adminUsers, readOnlyUsers, totalAuditLogs, recentAuditLogs, latestAuditLogs] =
        await Promise.all([
          fastify.prisma.user.count(),
          fastify.prisma.user.count({ where: { isActive: true } }),
          fastify.prisma.user.count({ where: { role: Role.ADMIN } }),
          fastify.prisma.user.count({ where: { role: Role.READ_ONLY } }),
          fastify.prisma.auditLog.count(),
          fastify.prisma.auditLog.findMany({
            where: {
              createdAt: {
                gte: from,
              },
            },
            select: {
              createdAt: true,
              action: true,
              entityType: true,
            },
            orderBy: { createdAt: 'asc' },
          }),
          fastify.prisma.auditLog.findMany({
            take: 5,
            orderBy: { createdAt: 'desc' },
            include: {
              actor: {
                select: {
                  fullName: true,
                  email: true,
                },
              },
            },
          }),
        ])

      const auditsByDayMap = new Map<string, number>()

      for (let index = 0; index < days; index += 1) {
        const date = new Date(from)
        date.setDate(from.getDate() + index)
        const key = date.toISOString().slice(0, 10)
        auditsByDayMap.set(key, 0)
      }

      for (const log of recentAuditLogs) {
        const key = log.createdAt.toISOString().slice(0, 10)
        auditsByDayMap.set(key, (auditsByDayMap.get(key) ?? 0) + 1)
      }

      return {
        users: {
          total: totalUsers,
          active: activeUsers,
          admins: adminUsers,
          readOnly: readOnlyUsers,
        },
        audit: {
          total: totalAuditLogs,
          lastNDays: recentAuditLogs.length,
          auditsByDay: [...auditsByDayMap.entries()].map(([date, count]) => ({
            date,
            count,
          })),
          latest: latestAuditLogs.map((log) => ({
            id: log.id,
            action: log.action,
            entityType: log.entityType,
            createdAt: log.createdAt.toISOString(),
            actorName: log.actor?.fullName ?? log.actor?.email ?? 'Sistema',
          })),
        },
      }
    }
  )
}
