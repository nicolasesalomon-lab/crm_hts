import Fastify from 'fastify'
import cors from '@fastify/cors'
import multipart from '@fastify/multipart'
import sensible from '@fastify/sensible'
import { env } from './config/env.js'
import { activityRoutes } from './modules/activities/routes.js'
import { adminRoutes } from './modules/admin/routes.js'
import { auditRoutes } from './modules/audit/routes.js'
import { authRoutes } from './modules/auth/routes.js'
import { companyRoutes } from './modules/companies/routes.js'
import { commitmentRoutes } from './modules/commitments/routes.js'
import { contactRoutes } from './modules/contacts/routes.js'
import { dashboardRoutes } from './modules/dashboard/routes.js'
import { healthRoutes } from './modules/health/routes.js'
import { internalTaskRoutes } from './modules/internal-tasks/routes.js'
import { notificationRoutes } from './modules/notifications/routes.js'
import { opportunityRoutes } from './modules/opportunities/routes.js'
import { projectRoutes } from './modules/projects/routes.js'
import { salesProjectionRoutes } from './modules/sales-projections/routes.js'
import { settingsRoutes } from './modules/settings/routes.js'
import { userRoutes } from './modules/users/routes.js'
import { authPlugin } from './plugins/auth.js'
import { prismaPlugin } from './plugins/prisma.js'

export async function buildApp() {
  const app = Fastify({
    logger: true,
  })

  await app.register(cors, {
    origin: true,
    credentials: true,
  })
  await app.register(multipart, {
    limits: {
      fileSize: env.UPLOAD_MAX_BYTES,
      files: 1,
    },
    throwFileSizeLimit: true,
  })
  await app.register(sensible)
  await app.register(prismaPlugin)
  await app.register(authPlugin)

  await app.register(healthRoutes, { prefix: '/api' })
  await app.register(authRoutes, { prefix: '/api' })
  await app.register(adminRoutes, { prefix: '/api' })
  await app.register(auditRoutes, { prefix: '/api' })
  await app.register(userRoutes, { prefix: '/api' })
  await app.register(companyRoutes, { prefix: '/api' })
  await app.register(contactRoutes, { prefix: '/api' })
  await app.register(dashboardRoutes, { prefix: '/api' })
  await app.register(opportunityRoutes, { prefix: '/api' })
  await app.register(activityRoutes, { prefix: '/api' })
  await app.register(projectRoutes, { prefix: '/api' })
  await app.register(commitmentRoutes, { prefix: '/api' })
  await app.register(internalTaskRoutes, { prefix: '/api' })
  await app.register(notificationRoutes, { prefix: '/api' })
  await app.register(salesProjectionRoutes, { prefix: '/api' })
  await app.register(settingsRoutes, { prefix: '/api' })

  app.get('/', async () => {
    return {
      service: 'crm-hts-api',
      env: env.PORT,
    }
  })

  return app
}
