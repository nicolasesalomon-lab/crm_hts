import { CommitmentStatus, Prisma, Role } from '@prisma/client'
import type { FastifyPluginAsync } from 'fastify'
import { z } from 'zod'
import {
  ensureActiveUser,
  ensureCompanyExists,
  ensureOpportunityMatchesCompany,
  ensureProjectMatchesCompany,
  mutationRoles,
  normalizeOptionalText,
  normalizeRequiredText,
  writeAuditLog,
} from '../crm/shared.js'

const commitmentQuerySchema = z.object({
  companyId: z.string().trim().optional(),
  opportunityId: z.string().trim().optional(),
  projectId: z.string().trim().optional(),
  taskId: z.string().trim().optional(),
  status: z.nativeEnum(CommitmentStatus).optional(),
})

const commitmentBodySchema = z.object({
  companyId: z.string().min(1),
  opportunityId: z.string().optional().nullable(),
  projectId: z.string().optional().nullable(),
  taskId: z.string().optional().nullable(),
  ownerUserId: z.string().optional().nullable(),
  type: z.string().min(2),
  title: z.string().min(2),
  value: z.string().min(1),
  dueDate: z.coerce.date().optional().nullable(),
  status: z.nativeEnum(CommitmentStatus).optional(),
  notes: z.string().optional().nullable(),
})

const commitmentPatchSchema = commitmentBodySchema.partial()

const MANAGER_APPROVAL_TYPES = new Set([
  'APROBACION_GERENCIA_CONVERSION',
  'DESCUENTO_APROBADO',
  'FECHA_ENTREGA_APROBADA',
])

function normalizeCommitmentType(type?: string | null) {
  return type?.trim().toUpperCase().replace(/\s+/g, '_') ?? null
}

function requiresAdminApprovalPermission(type?: string | null) {
  const normalizedType = normalizeCommitmentType(type)

  return Boolean(normalizedType && MANAGER_APPROVAL_TYPES.has(normalizedType))
}

function commitmentInclude() {
  return {
    company: { select: { id: true, name: true } },
    opportunity: { select: { id: true, title: true, stage: true } },
    project: { select: { id: true, title: true, status: true } },
    task: { select: { id: true, title: true, status: true } },
    createdByUser: { select: { id: true, fullName: true, email: true } },
    ownerUser: { select: { id: true, fullName: true, email: true } },
  } satisfies Prisma.CommitmentInclude
}

async function validateCommitmentRelations(
  fastify: Parameters<FastifyPluginAsync>[0],
  input: z.infer<typeof commitmentBodySchema>
) {
  const company = await ensureCompanyExists(fastify, input.companyId)

  if (!company) {
    return { ok: false as const, message: 'Empresa no encontrada' }
  }

  if (input.opportunityId) {
    const opportunity = await ensureOpportunityMatchesCompany(
      fastify,
      input.opportunityId,
      input.companyId
    )

    if (!opportunity) {
      return { ok: false as const, message: 'La oportunidad no pertenece a la empresa' }
    }
  }

  if (input.projectId) {
    const project = await ensureProjectMatchesCompany(fastify, input.projectId, input.companyId)

    if (!project) {
      return { ok: false as const, message: 'El proyecto no pertenece a la empresa' }
    }

    if (input.opportunityId && project.opportunityId !== input.opportunityId) {
      return { ok: false as const, message: 'El proyecto no corresponde a la oportunidad' }
    }
  }

  if (input.taskId) {
    const task = await fastify.prisma.internalTask.findFirst({
      where: { id: input.taskId, companyId: input.companyId },
      select: { id: true },
    })

    if (!task) {
      return { ok: false as const, message: 'La solicitud no pertenece a la empresa' }
    }
  }

  if (input.ownerUserId) {
    const owner = await ensureActiveUser(fastify, input.ownerUserId)

    if (!owner) {
      return { ok: false as const, message: 'Responsable inválido' }
    }
  }

  return { ok: true as const }
}

function buildCommitmentData(
  input: z.infer<typeof commitmentBodySchema>,
  createdByUserId?: string | null
) {
  return {
    companyId: input.companyId,
    opportunityId: input.opportunityId ?? null,
    projectId: input.projectId ?? null,
    taskId: input.taskId ?? null,
    createdByUserId: createdByUserId ?? null,
    ownerUserId: input.ownerUserId ?? null,
    type: normalizeCommitmentType(input.type) ?? normalizeRequiredText(input.type),
    title: normalizeRequiredText(input.title),
    value: normalizeRequiredText(input.value),
    dueDate: input.dueDate ?? null,
    status: input.status ?? CommitmentStatus.CONFIRMADO,
    notes: normalizeOptionalText(input.notes),
  }
}

export const commitmentRoutes: FastifyPluginAsync = async (fastify) => {
  fastify.get(
    '/commitments',
    {
      preHandler: fastify.authorize([Role.ADMIN, Role.USER, Role.BRANCH_MANAGER, Role.READ_ONLY]),
    },
    async (request, reply) => {
      const parsed = commitmentQuerySchema.safeParse(request.query)

      if (!parsed.success) {
        return reply.code(400).send({ message: 'Query inválida', issues: parsed.error.flatten() })
      }

      const commitments = await fastify.prisma.commitment.findMany({
        where: {
          ...(parsed.data.companyId ? { companyId: parsed.data.companyId } : {}),
          ...(parsed.data.opportunityId ? { opportunityId: parsed.data.opportunityId } : {}),
          ...(parsed.data.projectId ? { projectId: parsed.data.projectId } : {}),
          ...(parsed.data.taskId ? { taskId: parsed.data.taskId } : {}),
          ...(parsed.data.status ? { status: parsed.data.status } : {}),
        },
        orderBy: [{ dueDate: 'asc' }, { updatedAt: 'desc' }],
        include: commitmentInclude(),
      })

      return { commitments }
    }
  )

  fastify.post(
    '/commitments',
    {
      preHandler: fastify.authorize(mutationRoles),
    },
    async (request, reply) => {
      const parsed = commitmentBodySchema.safeParse(request.body)

      if (!parsed.success) {
        return reply.code(400).send({ message: 'Payload inválido', issues: parsed.error.flatten() })
      }

      const validation = await validateCommitmentRelations(fastify, parsed.data)

      if (!validation.ok) {
        return reply.code(400).send({ message: validation.message })
      }

      if (requiresAdminApprovalPermission(parsed.data.type) && request.authUser.role !== Role.ADMIN) {
        return reply
          .code(403)
          .send({ message: 'Solo Administración/Gerencia puede registrar esta aprobación' })
      }

      const data = buildCommitmentData(parsed.data, request.authUser.sub)
      const commitment = await fastify.prisma.commitment.create({
        data,
        include: commitmentInclude(),
      })

      await writeAuditLog(fastify, request.authUser.sub, 'commitment', commitment.id, 'CREATE', data)

      return reply.code(201).send({ commitment })
    }
  )

  fastify.patch(
    '/commitments/:id',
    {
      preHandler: fastify.authorize(mutationRoles),
    },
    async (request, reply) => {
      const params = z.object({ id: z.string().min(1) }).safeParse(request.params)
      const parsed = commitmentPatchSchema.safeParse(request.body)

      if (!params.success) {
        return reply.code(400).send({ message: 'Id inválido' })
      }

      if (!parsed.success) {
        return reply.code(400).send({ message: 'Payload inválido', issues: parsed.error.flatten() })
      }

      const existing = await fastify.prisma.commitment.findUnique({
        where: { id: params.data.id },
      })

      if (!existing) {
        return reply.code(404).send({ message: 'Compromiso no encontrado' })
      }

      const mergedInput: z.infer<typeof commitmentBodySchema> = {
        companyId: parsed.data.companyId ?? existing.companyId,
        opportunityId:
          parsed.data.opportunityId !== undefined
            ? parsed.data.opportunityId
            : existing.opportunityId,
        projectId: parsed.data.projectId !== undefined ? parsed.data.projectId : existing.projectId,
        taskId: parsed.data.taskId !== undefined ? parsed.data.taskId : existing.taskId,
        ownerUserId:
          parsed.data.ownerUserId !== undefined ? parsed.data.ownerUserId : existing.ownerUserId,
        type: parsed.data.type ?? existing.type,
        title: parsed.data.title ?? existing.title,
        value: parsed.data.value ?? existing.value,
        dueDate: parsed.data.dueDate !== undefined ? parsed.data.dueDate : existing.dueDate,
        status: parsed.data.status ?? existing.status,
        notes: parsed.data.notes !== undefined ? parsed.data.notes : existing.notes,
      }

      const validation = await validateCommitmentRelations(fastify, mergedInput)

      if (!validation.ok) {
        return reply.code(400).send({ message: validation.message })
      }

      if (requiresAdminApprovalPermission(mergedInput.type) && request.authUser.role !== Role.ADMIN) {
        return reply
          .code(403)
          .send({ message: 'Solo Administración/Gerencia puede modificar esta aprobación' })
      }

      const data = {
        ...(parsed.data.companyId ? { companyId: parsed.data.companyId } : {}),
        ...(parsed.data.opportunityId !== undefined
          ? { opportunityId: parsed.data.opportunityId ?? null }
          : {}),
        ...(parsed.data.projectId !== undefined ? { projectId: parsed.data.projectId ?? null } : {}),
        ...(parsed.data.taskId !== undefined ? { taskId: parsed.data.taskId ?? null } : {}),
        ...(parsed.data.ownerUserId !== undefined
          ? { ownerUserId: parsed.data.ownerUserId ?? null }
          : {}),
        ...(parsed.data.type
          ? { type: normalizeCommitmentType(parsed.data.type) ?? normalizeRequiredText(parsed.data.type) }
          : {}),
        ...(parsed.data.title ? { title: normalizeRequiredText(parsed.data.title) } : {}),
        ...(parsed.data.value ? { value: normalizeRequiredText(parsed.data.value) } : {}),
        ...(parsed.data.dueDate !== undefined ? { dueDate: parsed.data.dueDate } : {}),
        ...(parsed.data.status ? { status: parsed.data.status } : {}),
        ...(parsed.data.notes !== undefined ? { notes: normalizeOptionalText(parsed.data.notes) } : {}),
      }

      const commitment = await fastify.prisma.commitment.update({
        where: { id: existing.id },
        data,
        include: commitmentInclude(),
      })

      await writeAuditLog(fastify, request.authUser.sub, 'commitment', commitment.id, 'UPDATE', data)

      return { commitment }
    }
  )

  fastify.delete(
    '/commitments/:id',
    {
      preHandler: fastify.authorize(mutationRoles),
    },
    async (request, reply) => {
      const params = z.object({ id: z.string().min(1) }).safeParse(request.params)

      if (!params.success) {
        return reply.code(400).send({ message: 'Id inválido' })
      }

      const commitment = await fastify.prisma.commitment.findUnique({
        where: { id: params.data.id },
        select: { id: true, title: true },
      })

      if (!commitment) {
        return reply.code(404).send({ message: 'Compromiso no encontrado' })
      }

      await fastify.prisma.commitment.delete({ where: { id: commitment.id } })
      await writeAuditLog(fastify, request.authUser.sub, 'commitment', commitment.id, 'DELETE', commitment)

      return reply.code(204).send()
    }
  )
}
