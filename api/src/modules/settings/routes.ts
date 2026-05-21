import { Role } from '@prisma/client'
import type { FastifyPluginAsync } from 'fastify'
import { z } from 'zod'
import { normalizeOptionalText, normalizeRequiredText, writeAuditLog } from '../crm/shared.js'
import { getAttachmentStorageStatus } from '../../lib/attachment-storage.js'
import {
  ALERT_THRESHOLDS_KEY,
  alertThresholdsSchema,
  getAlertThresholds,
} from './alert-thresholds.js'
import {
  ACTIVITY_CATALOG_KEY,
  activityCatalogSchema,
  getActivityCatalog,
  normalizeActivityCatalog,
} from './activity-catalog.js'
import { operationModel } from './operation-model.js'

const catalogItemBodySchema = z.object({
  key: z
    .string()
    .min(2)
    .transform((value) => value.trim().toUpperCase().replace(/\s+/g, '_')),
  name: z.string().min(2).optional(),
  label: z.string().min(2).optional(),
  description: z.string().optional().nullable(),
  isActive: z.boolean().optional(),
  position: z.coerce.number().int().min(0).optional(),
})

const catalogItemPatchSchema = catalogItemBodySchema.partial()

export const settingsRoutes: FastifyPluginAsync = async (fastify) => {
  fastify.get(
    '/settings/operation-model',
    {
      preHandler: fastify.authorize([Role.ADMIN, Role.USER, Role.READ_ONLY]),
    },
    async () => {
      return {
        operationModel,
        attachmentStorage: getAttachmentStorageStatus(),
      }
    }
  )

  fastify.get(
    '/settings/activity-catalog',
    {
      preHandler: fastify.authorize([Role.ADMIN, Role.USER, Role.READ_ONLY]),
    },
    async () => {
      const catalog = await getActivityCatalog(fastify)

      return { catalog }
    }
  )

  fastify.patch(
    '/settings/activity-catalog',
    {
      preHandler: fastify.authorize([Role.ADMIN]),
    },
    async (request, reply) => {
      const parsed = activityCatalogSchema.partial().safeParse(request.body)

      if (!parsed.success) {
        return reply.code(400).send({
          message: 'Payload inválido',
          issues: parsed.error.flatten(),
        })
      }

      const currentCatalog = await getActivityCatalog(fastify)
      const catalog = normalizeActivityCatalog({
        ...currentCatalog,
        ...parsed.data,
      })

      const setting = await fastify.prisma.systemSetting.upsert({
        where: { key: ACTIVITY_CATALOG_KEY },
        update: { value: catalog },
        create: {
          key: ACTIVITY_CATALOG_KEY,
          value: catalog,
          description: 'Catálogo editable de medios y motivos para actividades del CRM',
        },
      })

      await writeAuditLog(
        fastify,
        request.authUser.sub,
        'system-setting',
        setting.key,
        'UPDATE',
        catalog
      )

      return { catalog }
    }
  )

  fastify.get(
    '/settings/alert-thresholds',
    {
      preHandler: fastify.authorize([Role.ADMIN, Role.USER, Role.READ_ONLY]),
    },
    async () => {
      const thresholds = await getAlertThresholds(fastify)

      return { thresholds }
    }
  )

  fastify.patch(
    '/settings/alert-thresholds',
    {
      preHandler: fastify.authorize([Role.ADMIN]),
    },
    async (request, reply) => {
      const parsed = alertThresholdsSchema.partial().safeParse(request.body)

      if (!parsed.success) {
        return reply.code(400).send({
          message: 'Payload inválido',
          issues: parsed.error.flatten(),
        })
      }

      const currentThresholds = await getAlertThresholds(fastify)
      const thresholds = {
        ...currentThresholds,
        ...parsed.data,
      }

      const setting = await fastify.prisma.systemSetting.upsert({
        where: { key: ALERT_THRESHOLDS_KEY },
        update: { value: thresholds },
        create: {
          key: ALERT_THRESHOLDS_KEY,
          value: thresholds,
          description: 'Umbrales operativos para generar alertas visuales del CRM',
        },
      })

      await writeAuditLog(
        fastify,
        request.authUser.sub,
        'system-setting',
        setting.key,
        'UPDATE',
        thresholds
      )

      return { thresholds }
    }
  )

  fastify.get(
    '/settings/departments',
    {
      preHandler: fastify.authorize([Role.ADMIN, Role.USER, Role.READ_ONLY]),
    },
    async () => {
      const departments = await fastify.prisma.department.findMany({
        orderBy: [{ position: 'asc' }, { name: 'asc' }],
        include: {
          _count: {
            select: {
              users: true,
              assignedTasks: true,
            },
          },
        },
      })

      return { departments }
    }
  )

  fastify.post(
    '/settings/departments',
    {
      preHandler: fastify.authorize([Role.ADMIN]),
    },
    async (request, reply) => {
      const parsed = catalogItemBodySchema
        .refine((data) => data.name, { message: 'Nombre requerido', path: ['name'] })
        .safeParse(request.body)

      if (!parsed.success) {
        return reply.code(400).send({
          message: 'Payload inválido',
          issues: parsed.error.flatten(),
        })
      }

      const data = {
        key: parsed.data.key,
        name: normalizeRequiredText(parsed.data.name!),
        description: normalizeOptionalText(parsed.data.description),
        isActive: parsed.data.isActive ?? true,
        position: parsed.data.position ?? 0,
      }

      const department = await fastify.prisma.department.create({ data })

      await writeAuditLog(fastify, request.authUser.sub, 'department', department.id, 'CREATE', data)

      return reply.code(201).send({ department })
    }
  )

  fastify.patch(
    '/settings/departments/:id',
    {
      preHandler: fastify.authorize([Role.ADMIN]),
    },
    async (request, reply) => {
      const params = z.object({ id: z.string().min(1) }).safeParse(request.params)
      const parsed = catalogItemPatchSchema.safeParse(request.body)

      if (!params.success) {
        return reply.code(400).send({ message: 'Id inválido' })
      }

      if (!parsed.success) {
        return reply.code(400).send({
          message: 'Payload inválido',
          issues: parsed.error.flatten(),
        })
      }

      const data = {
        ...(parsed.data.key ? { key: parsed.data.key } : {}),
        ...(parsed.data.name ? { name: normalizeRequiredText(parsed.data.name) } : {}),
        ...(parsed.data.description !== undefined
          ? { description: normalizeOptionalText(parsed.data.description) }
          : {}),
        ...(parsed.data.isActive !== undefined ? { isActive: parsed.data.isActive } : {}),
        ...(parsed.data.position !== undefined ? { position: parsed.data.position } : {}),
      }

      const department = await fastify.prisma.department.update({
        where: { id: params.data.id },
        data,
      })

      await writeAuditLog(fastify, request.authUser.sub, 'department', department.id, 'UPDATE', data)

      return { department }
    }
  )

  fastify.get(
    '/settings/contact-roles',
    {
      preHandler: fastify.authorize([Role.ADMIN, Role.USER, Role.READ_ONLY]),
    },
    async () => {
      const contactRoles = await fastify.prisma.contactRole.findMany({
        orderBy: [{ position: 'asc' }, { label: 'asc' }],
        include: {
          _count: {
            select: {
              opportunityContacts: true,
            },
          },
        },
      })

      return { contactRoles }
    }
  )

  fastify.post(
    '/settings/contact-roles',
    {
      preHandler: fastify.authorize([Role.ADMIN]),
    },
    async (request, reply) => {
      const parsed = catalogItemBodySchema
        .refine((data) => data.label, { message: 'Etiqueta requerida', path: ['label'] })
        .safeParse(request.body)

      if (!parsed.success) {
        return reply.code(400).send({
          message: 'Payload inválido',
          issues: parsed.error.flatten(),
        })
      }

      const data = {
        key: parsed.data.key,
        label: normalizeRequiredText(parsed.data.label!),
        description: normalizeOptionalText(parsed.data.description),
        isActive: parsed.data.isActive ?? true,
        position: parsed.data.position ?? 0,
      }

      const contactRole = await fastify.prisma.contactRole.create({ data })

      await writeAuditLog(fastify, request.authUser.sub, 'contact-role', contactRole.id, 'CREATE', data)

      return reply.code(201).send({ contactRole })
    }
  )

  fastify.patch(
    '/settings/contact-roles/:id',
    {
      preHandler: fastify.authorize([Role.ADMIN]),
    },
    async (request, reply) => {
      const params = z.object({ id: z.string().min(1) }).safeParse(request.params)
      const parsed = catalogItemPatchSchema.safeParse(request.body)

      if (!params.success) {
        return reply.code(400).send({ message: 'Id inválido' })
      }

      if (!parsed.success) {
        return reply.code(400).send({
          message: 'Payload inválido',
          issues: parsed.error.flatten(),
        })
      }

      const data = {
        ...(parsed.data.key ? { key: parsed.data.key } : {}),
        ...(parsed.data.label ? { label: normalizeRequiredText(parsed.data.label) } : {}),
        ...(parsed.data.description !== undefined
          ? { description: normalizeOptionalText(parsed.data.description) }
          : {}),
        ...(parsed.data.isActive !== undefined ? { isActive: parsed.data.isActive } : {}),
        ...(parsed.data.position !== undefined ? { position: parsed.data.position } : {}),
      }

      const contactRole = await fastify.prisma.contactRole.update({
        where: { id: params.data.id },
        data,
      })

      await writeAuditLog(fastify, request.authUser.sub, 'contact-role', contactRole.id, 'UPDATE', data)

      return { contactRole }
    }
  )
}
