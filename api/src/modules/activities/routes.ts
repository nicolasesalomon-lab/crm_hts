import { ActivityType, Prisma, Role } from '@prisma/client'
import type { FastifyPluginAsync } from 'fastify'
import { z } from 'zod'
import { env } from '../../config/env.js'
import {
  getAttachmentStorage,
  getDefaultAttachmentStorage,
  sanitizeAttachmentFileName,
  UnsupportedAttachmentStorageError,
} from '../../lib/attachment-storage.js'
import {
  ensureCompanyExists,
  ensureOpportunityMatchesCompany,
  ensureProjectMatchesCompany,
  hasGlobalReadAccess,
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
  projectId: z.string().trim().optional(),
  type: z.nativeEnum(ActivityType).optional(),
  from: z.coerce.date().optional(),
  to: z.coerce.date().optional(),
})

const activityBodySchema = z.object({
  companyId: z.string().min(1),
  contactId: z.string().optional().nullable(),
  contactIds: z.array(z.string().min(1)).optional(),
  opportunityId: z.string().optional().nullable(),
  projectId: z.string().optional().nullable(),
  parentActivityId: z.string().optional().nullable(),
  type: z.nativeEnum(ActivityType),
  medium: z.string().optional().nullable(),
  reason: z.string().optional().nullable(),
  subject: z.string().min(2),
  notes: z.string().optional().nullable(),
  happenedAt: z.coerce.date(),
  nextAction: z.string().optional().nullable(),
  nextActionDate: z.coerce.date().optional().nullable(),
})

const activityParamsSchema = z.object({ id: z.string().min(1) })
const attachmentParamsSchema = z.object({
  id: z.string().min(1),
  attachmentId: z.string().min(1),
})

type AuthUser = { sub: string; role: Role }
type ActivityBody = z.infer<typeof activityBodySchema>

function andWhere(...items: Prisma.ActivityWhereInput[]) {
  const conditions = items.filter((item) => Object.keys(item).length > 0)

  return conditions.length > 0 ? { AND: conditions } : {}
}

async function getActivityOwnerName(
  fastify: Parameters<FastifyPluginAsync>[0],
  userId: string
) {
  const user = await fastify.prisma.user.findUnique({
    where: { id: userId },
    select: { fullName: true },
  })

  return user?.fullName ?? null
}

function getActivityContactIds(input: Pick<ActivityBody, 'contactId' | 'contactIds'>) {
  return Array.from(
    new Set(
      [
        ...(input.contactIds ?? []),
        input.contactId ?? '',
      ].filter(Boolean)
    )
  )
}

function getPrimaryActivityContactId(input: Pick<ActivityBody, 'contactId' | 'contactIds'>) {
  return input.contactId ?? input.contactIds?.[0] ?? null
}

function buildActivityContactLinks(input: Pick<ActivityBody, 'contactId' | 'contactIds'>) {
  const primaryContactId = getPrimaryActivityContactId(input)

  return getActivityContactIds(input).map((contactId) => ({
    contactId,
    isPrimary: contactId === primaryContactId,
  }))
}

async function activityAccessWhere(
  fastify: Parameters<FastifyPluginAsync>[0],
  authUser: AuthUser
): Promise<Prisma.ActivityWhereInput> {
  if (hasGlobalReadAccess(authUser.role)) {
    return {}
  }

  const ownerName = await getActivityOwnerName(fastify, authUser.sub)
  const ownStandaloneActivity: Prisma.ActivityWhereInput | null = ownerName
      ? {
          opportunityId: null,
          projectId: null,
          OR: [
            { contact: { ownerName } },
            { contacts: { some: { contact: { ownerName } } } },
            { company: { ownerName } },
          ],
        }
    : null

  return {
    OR: [
      { opportunity: { ownerUserId: authUser.sub } },
      { opportunity: { collaborators: { some: { userId: authUser.sub } } } },
      { project: { ownerUserId: authUser.sub } },
      { project: { collaborators: { some: { userId: authUser.sub } } } },
      ...(ownStandaloneActivity ? [ownStandaloneActivity] : []),
    ],
  }
}

async function canUseActivityScope(
  fastify: Parameters<FastifyPluginAsync>[0],
  authUser: AuthUser,
  input: ActivityBody
) {
  if (authUser.role === Role.ADMIN) {
    return true
  }

  if (input.projectId) {
    const project = await fastify.prisma.project.findFirst({
      where: {
        id: input.projectId,
        OR: [
          { ownerUserId: authUser.sub },
          { collaborators: { some: { userId: authUser.sub } } },
        ],
      },
      select: { id: true },
    })

    if (project) {
      return true
    }
  }

  if (input.opportunityId) {
    const opportunity = await fastify.prisma.opportunity.findFirst({
      where: {
        id: input.opportunityId,
        OR: [
          { ownerUserId: authUser.sub },
          { collaborators: { some: { userId: authUser.sub } } },
        ],
      },
      select: { id: true },
    })

    if (opportunity) {
      return true
    }
  }

  if (input.projectId || input.opportunityId) {
    return false
  }

  const ownerName = await getActivityOwnerName(fastify, authUser.sub)

  if (!ownerName) {
    return false
  }

  const contactIds = getActivityContactIds(input)

  if (contactIds.length > 0) {
    const contact = await fastify.prisma.contact.findFirst({
      where: {
        id: { in: contactIds },
        OR: [{ ownerName }, { company: { ownerName } }],
      },
      select: { id: true },
    })

    if (contact) {
      return true
    }
  }

  const company = await fastify.prisma.company.findFirst({
    where: { id: input.companyId, ownerName },
    select: { id: true },
  })

  return Boolean(company)
}

function forbiddenActivityScopeMessage() {
  return 'Solo podés acceder a actividades propias o vinculadas a oportunidades/proyectos donde sos responsable o colaborador.'
}

function buildActivityData(input: z.infer<typeof activityBodySchema>) {
  return {
    companyId: input.companyId,
    contactId: getPrimaryActivityContactId(input),
    opportunityId: input.opportunityId ?? null,
    projectId: input.projectId ?? null,
    parentActivityId: input.parentActivityId ?? null,
    type: input.type,
    medium: normalizeOptionalText(input.medium),
    reason: normalizeOptionalText(input.reason),
    subject: normalizeRequiredText(input.subject),
    notes: normalizeOptionalText(input.notes),
    happenedAt: input.happenedAt,
    nextAction: normalizeOptionalText(input.nextAction),
    nextActionDate: input.nextActionDate ?? null,
  }
}

async function validateActivityRelations(
  fastify: Parameters<FastifyPluginAsync>[0],
  input: ActivityBody
) {
  const company = await ensureCompanyExists(fastify, input.companyId)

  if (!company) {
    return { ok: false as const, message: 'Empresa no encontrada' }
  }

  if (input.parentActivityId) {
    const parentActivity = await fastify.prisma.activity.findUnique({
      where: { id: input.parentActivityId },
      select: { id: true, companyId: true },
    })

    if (!parentActivity) {
      return { ok: false as const, message: 'La actividad anterior no existe' }
    }

    if (parentActivity.companyId !== input.companyId) {
      return {
        ok: false as const,
        message: 'La actividad anterior no pertenece a la empresa seleccionada',
      }
    }
  }

  const contactIds = getActivityContactIds(input)

  if (contactIds.length > 0) {
    const contacts = await fastify.prisma.contact.findMany({
      where: {
        id: { in: contactIds },
        companyId: input.companyId,
      },
      select: { id: true },
    })

    if (contacts.length !== contactIds.length) {
      return {
        ok: false as const,
        message: 'Uno o más contactos no pertenecen a la empresa seleccionada',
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

    const opportunityContactIds = new Set([
      opportunity.contactId,
      ...opportunity.contacts.map((contact) => contact.contactId),
    ].filter(Boolean))
    const hasSelectedOpportunityContact =
      contactIds.length === 0 ||
      opportunityContactIds.size === 0 ||
      contactIds.some((contactId) => opportunityContactIds.has(contactId))

    if (!hasSelectedOpportunityContact) {
      return {
        ok: false as const,
        message: 'La oportunidad no corresponde a ninguno de los contactos indicados',
      }
    }
  }

  if (input.projectId) {
    const project = await ensureProjectMatchesCompany(fastify, input.projectId, input.companyId)

    if (!project) {
      return {
        ok: false as const,
        message: 'El proyecto no pertenece a la empresa seleccionada',
      }
    }

    if (input.opportunityId && project.opportunityId !== input.opportunityId) {
      return {
        ok: false as const,
        message: 'El proyecto no corresponde a la oportunidad indicada',
      }
    }
  }

  return { ok: true as const }
}

export const activityRoutes: FastifyPluginAsync = async (fastify) => {
  fastify.get(
    '/activities',
    {
      preHandler: fastify.authorize([Role.ADMIN, Role.USER, Role.BRANCH_MANAGER, Role.READ_ONLY]),
    },
    async (request, reply) => {
      const parsed = activityQuerySchema.safeParse(request.query)

      if (!parsed.success) {
        return reply.code(400).send({
          message: 'Query inválida',
          issues: parsed.error.flatten(),
        })
      }

      const { q, companyId, contactId, opportunityId, projectId, type, from, to } = parsed.data
      const accessWhere = await activityAccessWhere(fastify, request.authUser)
      const filterWhere: Prisma.ActivityWhereInput = {
        ...(companyId ? { companyId } : {}),
        ...(contactId
          ? {
              OR: [
                { contactId },
                { contacts: { some: { contactId } } },
              ],
            }
          : {}),
        ...(opportunityId ? { opportunityId } : {}),
        ...(projectId ? { projectId } : {}),
        ...(type ? { type } : {}),
        ...(from || to
          ? {
              happenedAt: {
                ...(from ? { gte: from } : {}),
                ...(to ? { lte: to } : {}),
              },
            }
          : {}),
      }
      const searchWhere: Prisma.ActivityWhereInput = q
        ? {
            OR: [
              { subject: { contains: q, mode: 'insensitive' } },
              { notes: { contains: q, mode: 'insensitive' } },
              { nextAction: { contains: q, mode: 'insensitive' } },
              { company: { name: { contains: q, mode: 'insensitive' } } },
              { contact: { fullName: { contains: q, mode: 'insensitive' } } },
              { contacts: { some: { contact: { fullName: { contains: q, mode: 'insensitive' } } } } },
              { opportunity: { title: { contains: q, mode: 'insensitive' } } },
              { project: { title: { contains: q, mode: 'insensitive' } } },
            ],
          }
        : {}

      const activities = await fastify.prisma.activity.findMany({
        where: andWhere(filterWhere, searchWhere, accessWhere),
        orderBy: [{ happenedAt: 'desc' }, { updatedAt: 'desc' }],
        include: {
          company: {
            select: { id: true, name: true },
          },
          contact: {
            select: { id: true, fullName: true },
          },
          contacts: {
            orderBy: { createdAt: 'asc' },
            include: {
              contact: {
                select: { id: true, fullName: true },
              },
            },
          },
          opportunity: {
            select: {
              id: true,
              title: true,
              ownerUserId: true,
              ownerUser: { select: { id: true, fullName: true, email: true } },
            },
          },
          project: {
            select: {
              id: true,
              title: true,
              status: true,
              ownerUserId: true,
              ownerUser: { select: { id: true, fullName: true, email: true } },
            },
          },
          parentActivity: {
            select: {
              id: true,
              subject: true,
              happenedAt: true,
            },
          },
          followUpActivities: {
            orderBy: [{ happenedAt: 'asc' }, { updatedAt: 'asc' }],
            select: {
              id: true,
              subject: true,
              happenedAt: true,
            },
          },
        },
      })

      return { activities }
    }
  )

  fastify.get(
    '/activities/:id',
    {
      preHandler: fastify.authorize([Role.ADMIN, Role.USER, Role.BRANCH_MANAGER, Role.READ_ONLY]),
    },
    async (request, reply) => {
      const params = z.object({ id: z.string().min(1) }).safeParse(request.params)

      if (!params.success) {
        return reply.code(400).send({ message: 'Id inválido' })
      }

      const accessWhere = await activityAccessWhere(fastify, request.authUser)
      const activity = await fastify.prisma.activity.findFirst({
        where: andWhere({ id: params.data.id }, accessWhere),
        include: {
          company: true,
          contact: true,
          contacts: {
            orderBy: { createdAt: 'asc' },
            include: {
              contact: true,
            },
          },
          opportunity: {
            include: {
              ownerUser: { select: { id: true, fullName: true, email: true } },
            },
          },
          project: {
            include: {
              ownerUser: { select: { id: true, fullName: true, email: true } },
            },
          },
          attachments: {
            orderBy: { createdAt: 'desc' },
            include: {
              uploadedByUser: { select: { id: true, fullName: true, email: true } },
            },
          },
          parentActivity: true,
          followUpActivities: {
            orderBy: [{ happenedAt: 'asc' }, { updatedAt: 'asc' }],
            include: {
              company: true,
              contact: true,
              contacts: {
                orderBy: { createdAt: 'asc' },
                include: { contact: true },
              },
            },
          },
        },
      })

      if (!activity) {
        return reply.code(404).send({ message: 'Actividad no encontrada' })
      }

      return { activity }
    }
  )

  fastify.post(
    '/activities/:id/attachments',
    {
      preHandler: fastify.authorize(mutationRoles),
    },
    async (request, reply) => {
      const params = activityParamsSchema.safeParse(request.params)

      if (!params.success) {
        return reply.code(400).send({ message: 'Id inválido' })
      }

      if (!request.isMultipart()) {
        return reply.code(400).send({ message: 'La evidencia debe enviarse como multipart/form-data' })
      }

      const accessWhere = await activityAccessWhere(fastify, request.authUser)
      const activity = await fastify.prisma.activity.findFirst({
        where: andWhere({ id: params.data.id }, accessWhere),
        select: { id: true, subject: true },
      })

      if (!activity) {
        return reply.code(404).send({ message: 'Actividad no encontrada' })
      }

      const file = await request.file({
        limits: {
          fileSize: env.UPLOAD_MAX_BYTES,
          files: 1,
        },
      })

      if (!file) {
        return reply.code(400).send({ message: 'Adjuntá un archivo de evidencia' })
      }

      const buffer = await file.toBuffer()
      const storage = getDefaultAttachmentStorage()
      let savedFile

      try {
        savedFile = await storage.save({
          activityId: activity.id,
          fileName: file.filename,
          buffer,
        })
      } catch (error) {
        if (error instanceof UnsupportedAttachmentStorageError) {
          return reply.code(409).send({
            message: 'Proveedor de adjuntos no configurado',
            provider: storage.provider,
          })
        }

        throw error
      }

      try {
        const attachment = await fastify.prisma.activityAttachment.create({
          data: {
            activityId: activity.id,
            uploadedByUserId: request.authUser.sub,
            storageProvider: savedFile.storageProvider,
            storageKey: savedFile.storageKey,
            fileName: file.filename,
            mimeType: file.mimetype,
            sizeBytes: savedFile.sizeBytes,
          },
          include: {
            uploadedByUser: { select: { id: true, fullName: true, email: true } },
          },
        })

        await writeAuditLog(
          fastify,
          request.authUser.sub,
          'activity-attachment',
          attachment.id,
          'CREATE',
          { activityId: activity.id, fileName: attachment.fileName, sizeBytes: attachment.sizeBytes }
        )

        return reply.code(201).send({ attachment })
      } catch (error) {
        await storage.delete(savedFile.storageKey)
        throw error
      }
    }
  )

  fastify.get(
    '/activities/:id/attachments/:attachmentId/download',
    {
      preHandler: fastify.authorize([Role.ADMIN, Role.USER, Role.BRANCH_MANAGER, Role.READ_ONLY]),
    },
    async (request, reply) => {
      const params = attachmentParamsSchema.safeParse(request.params)

      if (!params.success) {
        return reply.code(400).send({ message: 'Id inválido' })
      }

      const accessWhere = await activityAccessWhere(fastify, request.authUser)
      const attachment = await fastify.prisma.activityAttachment.findFirst({
        where: {
          id: params.data.attachmentId,
          activityId: params.data.id,
          activity: { is: accessWhere },
        },
      })

      if (!attachment) {
        return reply.code(404).send({ message: 'Adjunto no encontrado' })
      }

      let download

      try {
        download = await getAttachmentStorage(attachment.storageProvider).open(attachment.storageKey)
      } catch (error) {
        if (error instanceof UnsupportedAttachmentStorageError) {
          return reply.code(409).send({ message: 'Proveedor de adjuntos no configurado' })
        }

        throw error
      }

      if (!download) {
        return reply.code(404).send({ message: 'Archivo local no encontrado' })
      }

      const safeFileName = sanitizeAttachmentFileName(attachment.fileName)

      return reply
        .type(attachment.mimeType)
        .header('Content-Length', download.sizeBytes)
        .header(
          'Content-Disposition',
          `attachment; filename="${safeFileName}"; filename*=UTF-8''${encodeURIComponent(attachment.fileName)}`
        )
        .send(download.stream)
    }
  )

  fastify.delete(
    '/activities/:id/attachments/:attachmentId',
    {
      preHandler: fastify.authorize(mutationRoles),
    },
    async (request, reply) => {
      const params = attachmentParamsSchema.safeParse(request.params)

      if (!params.success) {
        return reply.code(400).send({ message: 'Id inválido' })
      }

      const accessWhere = await activityAccessWhere(fastify, request.authUser)
      const attachment = await fastify.prisma.activityAttachment.findFirst({
        where: {
          id: params.data.attachmentId,
          activityId: params.data.id,
          activity: { is: accessWhere },
        },
      })

      if (!attachment) {
        return reply.code(404).send({ message: 'Adjunto no encontrado' })
      }

      let storage

      try {
        storage = getAttachmentStorage(attachment.storageProvider)
      } catch (error) {
        if (error instanceof UnsupportedAttachmentStorageError) {
          return reply.code(409).send({ message: 'Proveedor de adjuntos no configurado' })
        }

        throw error
      }

      await fastify.prisma.activityAttachment.delete({
        where: { id: attachment.id },
      })
      await storage.delete(attachment.storageKey)

      await writeAuditLog(
        fastify,
        request.authUser.sub,
        'activity-attachment',
        attachment.id,
        'DELETE',
        { activityId: attachment.activityId, fileName: attachment.fileName }
      )

      return reply.code(204).send()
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

      if (!(await canUseActivityScope(fastify, request.authUser, parsed.data))) {
        return reply.code(403).send({ message: forbiddenActivityScopeMessage() })
      }

      const data = buildActivityData(parsed.data)
      const activity = await fastify.prisma.activity.create({
        data: {
          ...data,
          contacts: {
            create: buildActivityContactLinks(parsed.data),
          },
        },
        include: {
          company: {
            select: { id: true, name: true },
          },
          contact: {
            select: { id: true, fullName: true },
          },
          contacts: {
            orderBy: { createdAt: 'asc' },
            include: {
              contact: {
                select: { id: true, fullName: true },
              },
            },
          },
          opportunity: {
            select: {
              id: true,
              title: true,
              ownerUserId: true,
              ownerUser: { select: { id: true, fullName: true, email: true } },
            },
          },
          project: {
            select: {
              id: true,
              title: true,
              status: true,
              ownerUserId: true,
              ownerUser: { select: { id: true, fullName: true, email: true } },
            },
          },
          parentActivity: {
            select: {
              id: true,
              subject: true,
              happenedAt: true,
            },
          },
          followUpActivities: {
            orderBy: [{ happenedAt: 'asc' }, { updatedAt: 'asc' }],
            select: {
              id: true,
              subject: true,
              happenedAt: true,
            },
          },
        },
      })

      const activityContactIds = getActivityContactIds({
        contactId: activity.contactId,
        contactIds: activity.contacts.map((contact) => contact.contactId),
      })

      for (const contactId of activityContactIds) {
        await syncActivitySnapshots(fastify, {
          contactId,
          opportunityId: activity.opportunityId,
          projectId: activity.projectId,
        })
      }

      if (activityContactIds.length === 0) {
        await syncActivitySnapshots(fastify, {
          opportunityId: activity.opportunityId,
          projectId: activity.projectId,
        })
      }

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

      const accessWhere = await activityAccessWhere(fastify, request.authUser)
      const existingActivity = await fastify.prisma.activity.findFirst({
        where: andWhere({ id: params.data.id }, accessWhere),
        include: {
          contacts: {
            select: { contactId: true },
          },
        },
      })

      if (!existingActivity) {
        return reply.code(404).send({ message: 'Actividad no encontrada' })
      }

      const shouldReplaceContactLinks =
        parsed.data.contactIds !== undefined || parsed.data.contactId !== undefined
      const mergedContactIds =
        parsed.data.contactIds !== undefined
          ? parsed.data.contactIds
          : parsed.data.contactId !== undefined
            ? [parsed.data.contactId].filter((contactId): contactId is string => Boolean(contactId))
            : existingActivity.contacts.map((contact) => contact.contactId)
      const mergedInput: z.infer<typeof activityBodySchema> = {
        companyId: parsed.data.companyId ?? existingActivity.companyId,
        contactId:
          parsed.data.contactId !== undefined
            ? parsed.data.contactId
            : getPrimaryActivityContactId({
                contactId: existingActivity.contactId,
                contactIds: mergedContactIds,
              }),
        contactIds: mergedContactIds,
        opportunityId:
          parsed.data.opportunityId !== undefined
            ? parsed.data.opportunityId
            : existingActivity.opportunityId,
        projectId:
          parsed.data.projectId !== undefined ? parsed.data.projectId : existingActivity.projectId,
        parentActivityId:
          parsed.data.parentActivityId !== undefined
            ? parsed.data.parentActivityId
            : existingActivity.parentActivityId,
        type: parsed.data.type ?? existingActivity.type,
        medium: parsed.data.medium !== undefined ? parsed.data.medium : existingActivity.medium,
        reason: parsed.data.reason !== undefined ? parsed.data.reason : existingActivity.reason,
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

      if (mergedInput.parentActivityId === params.data.id) {
        return reply.code(400).send({ message: 'Una actividad no puede ser seguimiento de sí misma' })
      }

      if (!(await canUseActivityScope(fastify, request.authUser, mergedInput))) {
        return reply.code(403).send({ message: forbiddenActivityScopeMessage() })
      }

      const data = {
        ...(parsed.data.companyId ? { companyId: parsed.data.companyId } : {}),
        ...(shouldReplaceContactLinks
          ? {
              contactId: getPrimaryActivityContactId(mergedInput),
              contacts: {
                deleteMany: {},
                create: buildActivityContactLinks(mergedInput),
              },
            }
          : {}),
        ...(parsed.data.opportunityId !== undefined
          ? { opportunityId: parsed.data.opportunityId ?? null }
          : {}),
        ...(parsed.data.projectId !== undefined ? { projectId: parsed.data.projectId ?? null } : {}),
        ...(parsed.data.parentActivityId !== undefined
          ? { parentActivityId: parsed.data.parentActivityId ?? null }
          : {}),
        ...(parsed.data.type ? { type: parsed.data.type } : {}),
        ...(parsed.data.medium !== undefined ? { medium: normalizeOptionalText(parsed.data.medium) } : {}),
        ...(parsed.data.reason !== undefined ? { reason: normalizeOptionalText(parsed.data.reason) } : {}),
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
        contactIds: existingActivity.contacts.map((contact) => contact.contactId),
        opportunityId: existingActivity.opportunityId,
        projectId: existingActivity.projectId,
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
          contacts: {
            orderBy: { createdAt: 'asc' },
            include: {
              contact: {
                select: { id: true, fullName: true },
              },
            },
          },
          opportunity: {
            select: {
              id: true,
              title: true,
              ownerUserId: true,
              ownerUser: { select: { id: true, fullName: true, email: true } },
            },
          },
          project: {
            select: {
              id: true,
              title: true,
              status: true,
              ownerUserId: true,
              ownerUser: { select: { id: true, fullName: true, email: true } },
            },
          },
          parentActivity: {
            select: {
              id: true,
              subject: true,
              happenedAt: true,
            },
          },
          followUpActivities: {
            orderBy: [{ happenedAt: 'asc' }, { updatedAt: 'asc' }],
            select: {
              id: true,
              subject: true,
              happenedAt: true,
            },
          },
        },
      })

      const previousContactIds = getActivityContactIds(previousLinks)
      const nextContactIds = getActivityContactIds({
        contactId: activity.contactId,
        contactIds: activity.contacts.map((contact) => contact.contactId),
      })

      for (const contactId of Array.from(new Set([...previousContactIds, ...nextContactIds]))) {
        await syncActivitySnapshots(fastify, {
          contactId,
          opportunityId: previousLinks.opportunityId,
          projectId: previousLinks.projectId,
        })
        await syncActivitySnapshots(fastify, {
          contactId,
          opportunityId: activity.opportunityId,
          projectId: activity.projectId,
        })
      }

      if (previousContactIds.length === 0 && nextContactIds.length === 0) {
        await syncActivitySnapshots(fastify, {
          opportunityId: previousLinks.opportunityId,
          projectId: previousLinks.projectId,
        })
        await syncActivitySnapshots(fastify, {
          opportunityId: activity.opportunityId,
          projectId: activity.projectId,
        })
      }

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

      const accessWhere = await activityAccessWhere(fastify, request.authUser)
      const activity = await fastify.prisma.activity.findFirst({
        where: andWhere({ id: params.data.id }, accessWhere),
        select: {
          id: true,
          subject: true,
          contactId: true,
          contacts: {
            select: { contactId: true },
          },
          opportunityId: true,
          projectId: true,
        },
      })

      if (!activity) {
        return reply.code(404).send({ message: 'Actividad no encontrada' })
      }

      await fastify.prisma.activity.delete({
        where: { id: params.data.id },
      })

      const activityContactIds = getActivityContactIds({
        contactId: activity.contactId,
        contactIds: activity.contacts.map((contact) => contact.contactId),
      })

      for (const contactId of activityContactIds) {
        await syncActivitySnapshots(fastify, {
          contactId,
          opportunityId: activity.opportunityId,
          projectId: activity.projectId,
        })
      }

      if (activityContactIds.length === 0) {
        await syncActivitySnapshots(fastify, {
          opportunityId: activity.opportunityId,
          projectId: activity.projectId,
        })
      }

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
