import type { FastifyPluginAsync } from 'fastify'
import { getAttachmentStorageStatus } from '../../lib/attachment-storage.js'

export const healthRoutes: FastifyPluginAsync = async (fastify) => {
  fastify.get('/health', async () => {
    return {
      ok: true,
      service: 'crm-hts-api',
      timestamp: new Date().toISOString(),
    }
  })

  fastify.get('/health/ready', async (_request, reply) => {
    const checks = {
      database: false,
      attachmentStorage: false,
    }

    try {
      await fastify.prisma.$queryRaw`SELECT 1`
      checks.database = true
    } catch {
      checks.database = false
    }

    const attachmentStorage = getAttachmentStorageStatus()
    checks.attachmentStorage = attachmentStorage.configured && attachmentStorage.implemented

    const ok = checks.database && checks.attachmentStorage

    return reply.code(ok ? 200 : 503).send({
      ok,
      service: 'crm-hts-api',
      timestamp: new Date().toISOString(),
      checks,
      attachmentStorage,
    })
  })
}
