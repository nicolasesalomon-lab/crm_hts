import type { FastifyPluginAsync } from 'fastify'

export const healthRoutes: FastifyPluginAsync = async (fastify) => {
  fastify.get('/health', async () => {
    return {
      ok: true,
      service: 'crm-hts-api',
      timestamp: new Date().toISOString(),
    }
  })
}
