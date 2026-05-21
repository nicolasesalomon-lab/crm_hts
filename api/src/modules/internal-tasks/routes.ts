import {
  CommitmentStatus,
  InternalTaskStatus,
  NotificationStatus,
  Prisma,
  Priority,
  Role,
} from '@prisma/client'
import type { FastifyInstance, FastifyPluginAsync } from 'fastify'
import { z } from 'zod'
import { env } from '../../config/env.js'
import { isSmtpConfigured, renderTaskAssignmentEmail, sendMail } from '../../lib/mailer.js'
import { getAlertThresholds } from '../settings/alert-thresholds.js'
import {
  ensureActiveDepartment,
  ensureActiveUser,
  ensureCompanyExists,
  ensureOpportunityMatchesCompany,
  ensureProjectMatchesCompany,
  mutationRoles,
  normalizeOptionalText,
  normalizeRequiredText,
  writeAuditLog,
} from '../crm/shared.js'

const taskQuerySchema = z.object({
  q: z.string().trim().optional(),
  companyId: z.string().trim().optional(),
  opportunityId: z.string().trim().optional(),
  projectId: z.string().trim().optional(),
  status: z.nativeEnum(InternalTaskStatus).optional(),
  priority: z.nativeEnum(Priority).optional(),
  assigneeUserId: z.string().trim().optional(),
  assigneeDepartmentId: z.string().trim().optional(),
  assignedToMe: z.coerce.boolean().optional(),
  requestedByMe: z.coerce.boolean().optional(),
})

const taskBaseBodySchema = z.object({
  companyId: z.string().min(1),
  opportunityId: z.string().optional().nullable(),
  projectId: z.string().optional().nullable(),
  activityId: z.string().optional().nullable(),
  parentTaskId: z.string().optional().nullable(),
  assigneeUserId: z.string().optional().nullable(),
  assigneeDepartmentId: z.string().optional().nullable(),
  title: z.string().min(2),
  description: z.string().optional().nullable(),
  status: z.nativeEnum(InternalTaskStatus).optional(),
  priority: z.nativeEnum(Priority).optional(),
  neededBy: z.coerce.date().optional().nullable(),
  response: z.string().optional().nullable(),
})

const taskBodySchema = taskBaseBodySchema.refine(
  (data) => data.assigneeUserId || data.assigneeDepartmentId,
  {
    message: 'Asigná la solicitud a una persona o área',
    path: ['assigneeUserId'],
  }
)

const taskPatchSchema = taskBaseBodySchema.partial().refine(
  (data) =>
    data.assigneeUserId !== null ||
    data.assigneeDepartmentId !== null ||
    data.assigneeUserId !== undefined ||
    data.assigneeDepartmentId !== undefined ||
    Object.keys(data).length > 0,
  {
    message: 'Payload inválido',
  }
)

const commitmentBodySchema = z.object({
  ownerUserId: z.string().optional().nullable(),
  type: z.string().min(2),
  title: z.string().min(2),
  value: z.string().min(1),
  dueDate: z.coerce.date().optional().nullable(),
  status: z.nativeEnum(CommitmentStatus).optional(),
  notes: z.string().optional().nullable(),
})

const MANAGER_APPROVAL_TYPES = new Set([
  'APROBACION_GERENCIA_CONVERSION',
  'DESCUENTO_APROBADO',
  'FECHA_ENTREGA_APROBADA',
])

function normalizeCommitmentType(type: string) {
  return type.trim().toUpperCase().replace(/\s+/g, '_')
}

function requiresAdminApprovalPermission(type: string) {
  return MANAGER_APPROVAL_TYPES.has(normalizeCommitmentType(type))
}

function addDays(date: Date, days: number) {
  const nextDate = new Date(date)
  nextDate.setUTCDate(nextDate.getUTCDate() + days)
  return nextDate
}

function isClosedTaskStatus(status: InternalTaskStatus) {
  return status === InternalTaskStatus.RESUELTA || status === InternalTaskStatus.CANCELADA
}

function isOpenTaskStatus(status: InternalTaskStatus) {
  return !isClosedTaskStatus(status)
}

type TaskAccessContext = {
  requesterUserId: string | null
  assigneeUserId: string | null
  assigneeDepartmentId: string | null
}

type CurrentUserContext = {
  sub: string
  role: Role
  departmentId: string | null
}

function canOperateTask(user: CurrentUserContext, task: TaskAccessContext) {
  if (user.role === Role.READ_ONLY) {
    return false
  }

  if (user.role === Role.ADMIN) {
    return true
  }

  if (task.requesterUserId === user.sub || task.assigneeUserId === user.sub) {
    return true
  }

  return Boolean(user.departmentId && task.assigneeDepartmentId === user.departmentId)
}

function taskPermissions(user: CurrentUserContext, task: TaskAccessContext) {
  if (user.role === Role.READ_ONLY) {
    return {
      canUpdate: false,
      canCreateCommitment: false,
      canDelete: false,
    }
  }

  const canOperate = canOperateTask(user, task)

  return {
    canUpdate: canOperate,
    canCreateCommitment: canOperate,
    canDelete: user.role === Role.ADMIN || task.requesterUserId === user.sub,
  }
}

function taskInclude() {
  return {
    company: { select: { id: true, name: true } },
    opportunity: { select: { id: true, title: true, stage: true } },
    project: { select: { id: true, title: true, status: true } },
    activity: { select: { id: true, subject: true, happenedAt: true } },
    requesterUser: { select: { id: true, fullName: true, email: true } },
    assigneeUser: { select: { id: true, fullName: true, email: true } },
    assigneeDepartment: { select: { id: true, key: true, name: true } },
    commitments: {
      orderBy: [{ dueDate: 'asc' }, { updatedAt: 'desc' }],
      take: 10,
    },
  } satisfies Prisma.InternalTaskInclude
}

function taskDetailInclude() {
  return {
    ...taskInclude(),
    parentTask: {
      include: {
        requesterUser: { select: { id: true, fullName: true, email: true } },
        assigneeUser: { select: { id: true, fullName: true, email: true } },
        assigneeDepartment: { select: { id: true, key: true, name: true } },
      },
    },
    childTasks: {
      orderBy: [{ createdAt: 'asc' }],
      include: {
        requesterUser: { select: { id: true, fullName: true, email: true } },
        assigneeUser: { select: { id: true, fullName: true, email: true } },
        assigneeDepartment: { select: { id: true, key: true, name: true } },
        commitments: {
          orderBy: [{ dueDate: 'asc' }, { updatedAt: 'desc' }],
          take: 10,
        },
      },
    },
  } satisfies Prisma.InternalTaskInclude
}

function taskThreadInclude() {
  return {
    requesterUser: { select: { id: true, fullName: true, email: true } },
    assigneeUser: { select: { id: true, fullName: true, email: true } },
    assigneeDepartment: { select: { id: true, key: true, name: true } },
  } satisfies Prisma.InternalTaskInclude
}

async function getAncestorTasks(fastify: FastifyInstance, parentTaskId: string | null) {
  const ancestors = []
  const visitedTaskIds = new Set<string>()
  let nextParentTaskId = parentTaskId

  while (nextParentTaskId && !visitedTaskIds.has(nextParentTaskId) && ancestors.length < 20) {
    visitedTaskIds.add(nextParentTaskId)

    const parentTask = await fastify.prisma.internalTask.findUnique({
      where: { id: nextParentTaskId },
      include: taskThreadInclude(),
    })

    if (!parentTask) {
      break
    }

    ancestors.unshift(parentTask)
    nextParentTaskId = parentTask.parentTaskId
  }

  return ancestors
}

async function validateTaskRelations(
  fastify: FastifyInstance,
  input: z.infer<typeof taskBodySchema>
) {
  const company = await ensureCompanyExists(fastify, input.companyId)

  if (!company) {
    return { ok: false as const, message: 'Empresa no encontrada' }
  }

  if (!input.assigneeUserId && !input.assigneeDepartmentId) {
    return { ok: false as const, message: 'Asigná la solicitud a una persona o área' }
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
      return {
        ok: false as const,
        message: 'El proyecto no corresponde a la oportunidad indicada',
      }
    }
  }

  if (input.activityId) {
    const activity = await fastify.prisma.activity.findFirst({
      where: { id: input.activityId, companyId: input.companyId },
      select: { id: true },
    })

    if (!activity) {
      return { ok: false as const, message: 'La actividad no pertenece a la empresa' }
    }
  }

  if (input.parentTaskId) {
    const parentTask = await fastify.prisma.internalTask.findFirst({
      where: { id: input.parentTaskId, companyId: input.companyId },
      select: { id: true },
    })

    if (!parentTask) {
      return { ok: false as const, message: 'La tarea origen no pertenece a la empresa' }
    }
  }

  if (input.assigneeUserId) {
    const user = await ensureActiveUser(fastify, input.assigneeUserId)

    if (!user) {
      return { ok: false as const, message: 'Usuario asignado inválido' }
    }
  }

  if (input.assigneeDepartmentId) {
    const department = await ensureActiveDepartment(fastify, input.assigneeDepartmentId)

    if (!department) {
      return { ok: false as const, message: 'Área asignada inválida' }
    }
  }

  return { ok: true as const }
}

function buildTaskData(
  input: z.infer<typeof taskBodySchema>,
  requesterUserId: string | null
) {
  const isResolved = input.status === InternalTaskStatus.RESUELTA
  const hasResponse = normalizeOptionalText(input.response)

  return {
    companyId: input.companyId,
    opportunityId: input.opportunityId ?? null,
    projectId: input.projectId ?? null,
    activityId: input.activityId ?? null,
    parentTaskId: input.parentTaskId ?? null,
    requesterUserId,
    assigneeUserId: input.assigneeUserId ?? null,
    assigneeDepartmentId: input.assigneeDepartmentId ?? null,
    title: normalizeRequiredText(input.title),
    description: normalizeOptionalText(input.description),
    status: input.status ?? InternalTaskStatus.PENDIENTE,
    priority: input.priority ?? Priority.MEDIA,
    neededBy: input.neededBy ?? null,
    response: hasResponse,
    respondedAt: hasResponse ? new Date() : null,
    resolvedAt: isResolved ? new Date() : null,
  }
}

async function createAssignmentNotification(
  fastify: FastifyInstance,
  task: {
    id: string
    title: string
    neededBy: Date | null
    assigneeUserId: string | null
    assigneeDepartmentId: string | null
  }
) {
  await fastify.prisma.notification.create({
    data: {
      userId: task.assigneeUserId,
      departmentId: task.assigneeDepartmentId,
      taskId: task.id,
      type: 'TASK_ASSIGNED',
      severity: task.neededBy && task.neededBy.getTime() < Date.now() ? 'CRITICAL' : 'INFO',
      title: 'Nueva solicitud interna',
      message: task.title,
      dueAt: task.neededBy,
    },
  })
}

async function reactivateTaskNotifications(
  fastify: FastifyInstance,
  task: {
    id: string
    title: string
    neededBy: Date | null
  }
) {
  const now = new Date()
  const thresholds = await getAlertThresholds(fastify)
  const taskDueSoon = addDays(now, thresholds.taskDueSoonDays)
  const shouldReactivateDueAlert = Boolean(
    task.neededBy && task.neededBy.getTime() <= taskDueSoon.getTime()
  )

  await fastify.prisma.notification.updateMany({
    where: {
      taskId: task.id,
      type: {
        in: shouldReactivateDueAlert ? ['TASK_ASSIGNED', 'TASK_DUE'] : ['TASK_ASSIGNED'],
      },
      status: { not: NotificationStatus.ACTIVE },
    },
    data: {
      status: NotificationStatus.ACTIVE,
      readAt: null,
      resolvedAt: null,
      snoozedUntil: null,
      message: task.title,
      dueAt: task.neededBy,
    },
  })
}

async function resolveTaskNotifications(
  fastify: FastifyInstance,
  taskIds: string[],
  resolvedAt: Date
) {
  if (taskIds.length === 0) {
    return
  }

  await fastify.prisma.notification.updateMany({
    where: {
      taskId: { in: taskIds },
      status: { not: NotificationStatus.RESOLVED },
    },
    data: {
      status: NotificationStatus.RESOLVED,
      readAt: resolvedAt,
      resolvedAt,
      snoozedUntil: null,
    },
  })
}

async function closeTaskResolutionCycle(
  fastify: FastifyInstance,
  input: {
    actorUserId: string
    taskId: string
    parentTaskId: string | null
    taskTitle: string
    response: string | null
    resolvedAt: Date
  }
) {
  const ancestorTasks = await getAncestorTasks(fastify, input.parentTaskId)
  const openAncestorIds = ancestorTasks
    .filter((task) => isOpenTaskStatus(task.status))
    .map((task) => task.id)
  const taskIdsToResolve = [input.taskId, ...ancestorTasks.map((task) => task.id)]

  if (openAncestorIds.length > 0) {
    const cascadeResponse = [
      `Cerrada automáticamente al resolverse la derivación "${input.taskTitle}".`,
      input.response ? `Respuesta final: ${input.response}` : null,
    ]
      .filter(Boolean)
      .join(' ')

    await fastify.prisma.internalTask.updateMany({
      where: { id: { in: openAncestorIds } },
      data: {
        status: InternalTaskStatus.RESUELTA,
        response: cascadeResponse,
        respondedAt: input.resolvedAt,
        resolvedAt: input.resolvedAt,
      },
    })

    for (const taskId of openAncestorIds) {
      await writeAuditLog(fastify, input.actorUserId, 'internal-task', taskId, 'CASCADE_RESOLVE', {
        resolvedByTaskId: input.taskId,
        resolvedByTaskTitle: input.taskTitle,
        response: input.response,
      })
    }
  }

  await resolveTaskNotifications(fastify, taskIdsToResolve, input.resolvedAt)
}

type AssignmentEmailTask = {
  id: string
  title: string
  description: string | null
  priority: Priority
  neededBy: Date | null
  assigneeUserId: string | null
  assigneeDepartmentId: string | null
  company: { name: string }
  requesterUser: { fullName: string; email: string } | null
  assigneeUser: { id: string; fullName: string; email: string } | null
  assigneeDepartment: { id: string; key: string; name: string } | null
}

async function sendAssignmentEmail(fastify: FastifyInstance, task: AssignmentEmailTask) {
  if (!isSmtpConfigured()) {
    fastify.log.debug({ taskId: task.id }, 'Task assignment email skipped: SMTP not configured')
    return
  }

  const recipients = new Map<string, { id: string; fullName: string; email: string }>()

  if (task.assigneeUser) {
    recipients.set(task.assigneeUser.id, task.assigneeUser)
  }

  if (task.assigneeDepartmentId) {
    const departmentUsers = await fastify.prisma.user.findMany({
      where: {
        departmentId: task.assigneeDepartmentId,
        isActive: true,
        role: { in: [Role.ADMIN, Role.USER] },
      },
      select: {
        id: true,
        fullName: true,
        email: true,
      },
    })

    for (const user of departmentUsers) {
      recipients.set(user.id, user)
    }
  }

  if (recipients.size === 0) {
    fastify.log.warn({ taskId: task.id }, 'Task assignment email has no recipients')
    return
  }

  const taskUrl = new URL(`/solicitudes/${task.id}`, env.APP_BASE_URL).toString()
  const assigneeLabel = [task.assigneeUser?.fullName, task.assigneeDepartment?.name]
    .filter(Boolean)
    .join(' / ')

  const results = await Promise.allSettled(
    Array.from(recipients.values()).map(async (recipient) => {
      const template = renderTaskAssignmentEmail({
        recipientName: recipient.fullName,
        taskTitle: task.title,
        taskUrl,
        companyName: task.company.name,
        requesterName: task.requesterUser?.fullName,
        assigneeLabel,
        neededBy: task.neededBy,
        priority: task.priority,
        description: task.description,
      })

      await sendMail({
        to: recipient.email,
        subject: template.subject,
        text: template.text,
        html: template.html,
      })
    })
  )

  const rejected = results.filter((result) => result.status === 'rejected')

  if (rejected.length > 0) {
    fastify.log.error(
      { taskId: task.id, failedCount: rejected.length, recipientCount: recipients.size },
      'Task assignment email failed for one or more recipients'
    )
  }
}

export const internalTaskRoutes: FastifyPluginAsync = async (fastify) => {
  fastify.get(
    '/internal-tasks',
    {
      preHandler: fastify.authorize([Role.ADMIN, Role.USER, Role.BRANCH_MANAGER, Role.READ_ONLY]),
    },
    async (request, reply) => {
      const parsed = taskQuerySchema.safeParse(request.query)

      if (!parsed.success) {
        return reply.code(400).send({
          message: 'Query inválida',
          issues: parsed.error.flatten(),
        })
      }

      const currentUser = parsed.data.assignedToMe
        ? await fastify.prisma.user.findUnique({
            where: { id: request.authUser.sub },
            select: { id: true, departmentId: true },
          })
        : null

      const { q, companyId, opportunityId, projectId, status, priority } = parsed.data
      const tasks = await fastify.prisma.internalTask.findMany({
        where: {
          ...(companyId ? { companyId } : {}),
          ...(opportunityId ? { opportunityId } : {}),
          ...(projectId ? { projectId } : {}),
          ...(status ? { status } : {}),
          ...(priority ? { priority } : {}),
          ...(parsed.data.assigneeUserId ? { assigneeUserId: parsed.data.assigneeUserId } : {}),
          ...(parsed.data.assigneeDepartmentId
            ? { assigneeDepartmentId: parsed.data.assigneeDepartmentId }
            : {}),
          ...(parsed.data.requestedByMe ? { requesterUserId: request.authUser.sub } : {}),
          ...(currentUser
            ? {
                OR: [
                  { assigneeUserId: currentUser.id },
                  ...(currentUser.departmentId
                    ? [{ assigneeDepartmentId: currentUser.departmentId }]
                    : []),
                ],
              }
            : {}),
          ...(q
            ? {
                OR: [
                  { title: { contains: q, mode: 'insensitive' } },
                  { description: { contains: q, mode: 'insensitive' } },
                  { response: { contains: q, mode: 'insensitive' } },
                  { company: { name: { contains: q, mode: 'insensitive' } } },
                  { opportunity: { title: { contains: q, mode: 'insensitive' } } },
                  { project: { title: { contains: q, mode: 'insensitive' } } },
                ],
              }
            : {}),
        },
        orderBy: [{ neededBy: 'asc' }, { updatedAt: 'desc' }],
        include: taskInclude(),
      })

      return {
        tasks: tasks.map((task) => ({
          ...task,
          permissions: taskPermissions(request.authUser, task),
        })),
      }
    }
  )

  fastify.get(
    '/internal-tasks/:id',
    {
      preHandler: fastify.authorize([Role.ADMIN, Role.USER, Role.BRANCH_MANAGER, Role.READ_ONLY]),
    },
    async (request, reply) => {
      const params = z.object({ id: z.string().min(1) }).safeParse(request.params)

      if (!params.success) {
        return reply.code(400).send({ message: 'Id inválido' })
      }

      const task = await fastify.prisma.internalTask.findUnique({
        where: { id: params.data.id },
        include: taskDetailInclude(),
      })

      if (!task) {
        return reply.code(404).send({ message: 'Solicitud no encontrada' })
      }

      const ancestorTasks = await getAncestorTasks(fastify, task.parentTaskId)

      return {
        task: {
          ...task,
          ancestorTasks,
          permissions: taskPermissions(request.authUser, task),
        },
      }
    }
  )

  fastify.post(
    '/internal-tasks',
    {
      preHandler: fastify.authorize(mutationRoles),
    },
    async (request, reply) => {
      const parsed = taskBodySchema.safeParse(request.body)

      if (!parsed.success) {
        return reply.code(400).send({
          message: 'Payload inválido',
          issues: parsed.error.flatten(),
        })
      }

      const validation = await validateTaskRelations(fastify, parsed.data)

      if (!validation.ok) {
        return reply.code(400).send({ message: validation.message })
      }

      const data = buildTaskData(parsed.data, request.authUser.sub)
      const task = await fastify.prisma.internalTask.create({
        data,
        include: taskInclude(),
      })

      await createAssignmentNotification(fastify, task)
      await sendAssignmentEmail(fastify, task)
      await writeAuditLog(fastify, request.authUser.sub, 'internal-task', task.id, 'CREATE', data)

      return reply.code(201).send({ task })
    }
  )

  fastify.patch(
    '/internal-tasks/:id',
    {
      preHandler: fastify.authorize(mutationRoles),
    },
    async (request, reply) => {
      const params = z.object({ id: z.string().min(1) }).safeParse(request.params)
      const parsed = taskPatchSchema.safeParse(request.body)

      if (!params.success) {
        return reply.code(400).send({ message: 'Id inválido' })
      }

      if (!parsed.success) {
        return reply.code(400).send({
          message: 'Payload inválido',
          issues: parsed.error.flatten(),
        })
      }

      const existingTask = await fastify.prisma.internalTask.findUnique({
        where: { id: params.data.id },
      })

      if (!existingTask) {
        return reply.code(404).send({ message: 'Solicitud no encontrada' })
      }

      if (!canOperateTask(request.authUser, existingTask)) {
        return reply.code(403).send({ message: 'Sin permisos para modificar esta solicitud' })
      }

      const mergedInput: z.infer<typeof taskBodySchema> = {
        companyId: parsed.data.companyId ?? existingTask.companyId,
        opportunityId:
          parsed.data.opportunityId !== undefined
            ? parsed.data.opportunityId
            : existingTask.opportunityId,
        projectId:
          parsed.data.projectId !== undefined ? parsed.data.projectId : existingTask.projectId,
        activityId:
          parsed.data.activityId !== undefined ? parsed.data.activityId : existingTask.activityId,
        parentTaskId:
          parsed.data.parentTaskId !== undefined
            ? parsed.data.parentTaskId
            : existingTask.parentTaskId,
        assigneeUserId:
          parsed.data.assigneeUserId !== undefined
            ? parsed.data.assigneeUserId
            : existingTask.assigneeUserId,
        assigneeDepartmentId:
          parsed.data.assigneeDepartmentId !== undefined
            ? parsed.data.assigneeDepartmentId
            : existingTask.assigneeDepartmentId,
        title: parsed.data.title ?? existingTask.title,
        description:
          parsed.data.description !== undefined
            ? parsed.data.description
            : existingTask.description,
        status: parsed.data.status ?? existingTask.status,
        priority: parsed.data.priority ?? existingTask.priority,
        neededBy:
          parsed.data.neededBy !== undefined ? parsed.data.neededBy : existingTask.neededBy,
        response: parsed.data.response !== undefined ? parsed.data.response : existingTask.response,
      }

      const validation = await validateTaskRelations(fastify, mergedInput)

      if (!validation.ok) {
        return reply.code(400).send({ message: validation.message })
      }

      const nextResponse =
        parsed.data.response !== undefined
          ? normalizeOptionalText(parsed.data.response)
          : existingTask.response
      const isNewResolution =
        parsed.data.status === InternalTaskStatus.RESUELTA &&
        existingTask.status !== InternalTaskStatus.RESUELTA
      const resolvedAt = isNewResolution ? new Date() : null
      const isReopened =
        parsed.data.status !== undefined &&
        isClosedTaskStatus(existingTask.status) &&
        isOpenTaskStatus(parsed.data.status)
      const notificationRelevant =
        parsed.data.assigneeUserId !== undefined ||
        parsed.data.assigneeDepartmentId !== undefined ||
        parsed.data.neededBy !== undefined
      const assigneeChanged =
        mergedInput.assigneeUserId !== existingTask.assigneeUserId ||
        mergedInput.assigneeDepartmentId !== existingTask.assigneeDepartmentId

      const data = {
        ...(parsed.data.companyId ? { companyId: parsed.data.companyId } : {}),
        ...(parsed.data.opportunityId !== undefined
          ? { opportunityId: parsed.data.opportunityId ?? null }
          : {}),
        ...(parsed.data.projectId !== undefined ? { projectId: parsed.data.projectId ?? null } : {}),
        ...(parsed.data.activityId !== undefined
          ? { activityId: parsed.data.activityId ?? null }
          : {}),
        ...(parsed.data.parentTaskId !== undefined
          ? { parentTaskId: parsed.data.parentTaskId ?? null }
          : {}),
        ...(parsed.data.assigneeUserId !== undefined
          ? { assigneeUserId: parsed.data.assigneeUserId ?? null }
          : {}),
        ...(parsed.data.assigneeDepartmentId !== undefined
          ? { assigneeDepartmentId: parsed.data.assigneeDepartmentId ?? null }
          : {}),
        ...(parsed.data.title ? { title: normalizeRequiredText(parsed.data.title) } : {}),
        ...(parsed.data.description !== undefined
          ? { description: normalizeOptionalText(parsed.data.description) }
          : {}),
        ...(parsed.data.status ? { status: parsed.data.status } : {}),
        ...(parsed.data.priority ? { priority: parsed.data.priority } : {}),
        ...(parsed.data.neededBy !== undefined ? { neededBy: parsed.data.neededBy } : {}),
        ...(parsed.data.response !== undefined
          ? {
              response: nextResponse,
              respondedAt: nextResponse ? new Date() : null,
            }
          : {}),
        ...(resolvedAt ? { resolvedAt } : {}),
        ...(isReopened ? { resolvedAt: null } : {}),
      }

      const task = await fastify.prisma.internalTask.update({
        where: { id: params.data.id },
        data,
        include: taskInclude(),
      })

      if (notificationRelevant) {
        await createAssignmentNotification(fastify, task)
      }

      if (isReopened) {
        await reactivateTaskNotifications(fastify, task)
      }

      if (resolvedAt) {
        await closeTaskResolutionCycle(fastify, {
          actorUserId: request.authUser.sub,
          taskId: task.id,
          parentTaskId: task.parentTaskId,
          taskTitle: task.title,
          response: nextResponse,
          resolvedAt,
        })
      }

      if (assigneeChanged) {
        await sendAssignmentEmail(fastify, task)
      }

      await writeAuditLog(fastify, request.authUser.sub, 'internal-task', task.id, 'UPDATE', data)

      return {
        task: {
          ...task,
          permissions: taskPermissions(request.authUser, task),
        },
      }
    }
  )

  fastify.post(
    '/internal-tasks/:id/commitments',
    {
      preHandler: fastify.authorize(mutationRoles),
    },
    async (request, reply) => {
      const params = z.object({ id: z.string().min(1) }).safeParse(request.params)
      const parsed = commitmentBodySchema.safeParse(request.body)

      if (!params.success) {
        return reply.code(400).send({ message: 'Id inválido' })
      }

      if (!parsed.success) {
        return reply.code(400).send({
          message: 'Payload inválido',
          issues: parsed.error.flatten(),
        })
      }

      const task = await fastify.prisma.internalTask.findUnique({
        where: { id: params.data.id },
      })

      if (!task) {
        return reply.code(404).send({ message: 'Solicitud no encontrada' })
      }

      if (!canOperateTask(request.authUser, task)) {
        return reply.code(403).send({ message: 'Sin permisos para comprometer esta solicitud' })
      }

      if (parsed.data.ownerUserId) {
        const owner = await ensureActiveUser(fastify, parsed.data.ownerUserId)

        if (!owner) {
          return reply.code(400).send({ message: 'Responsable del compromiso inválido' })
        }
      }

      if (requiresAdminApprovalPermission(parsed.data.type) && request.authUser.role !== Role.ADMIN) {
        return reply
          .code(403)
          .send({ message: 'Solo Administración/Gerencia puede registrar esta aprobación' })
      }

      const data = {
        companyId: task.companyId,
        opportunityId: task.opportunityId,
        projectId: task.projectId,
        taskId: task.id,
        createdByUserId: request.authUser.sub,
        ownerUserId: parsed.data.ownerUserId ?? null,
        type: normalizeCommitmentType(parsed.data.type),
        title: normalizeRequiredText(parsed.data.title),
        value: normalizeRequiredText(parsed.data.value),
        dueDate: parsed.data.dueDate ?? null,
        status: parsed.data.status ?? CommitmentStatus.CONFIRMADO,
        notes: normalizeOptionalText(parsed.data.notes),
      }

      const commitment = await fastify.prisma.commitment.create({
        data,
      })

      await writeAuditLog(
        fastify,
        request.authUser.sub,
        'commitment',
        commitment.id,
        'CREATE_FROM_TASK',
        data
      )

      return reply.code(201).send({ commitment })
    }
  )

  fastify.delete(
    '/internal-tasks/:id',
    {
      preHandler: fastify.authorize(mutationRoles),
    },
    async (request, reply) => {
      const params = z.object({ id: z.string().min(1) }).safeParse(request.params)

      if (!params.success) {
        return reply.code(400).send({ message: 'Id inválido' })
      }

      const task = await fastify.prisma.internalTask.findUnique({
        where: { id: params.data.id },
        select: {
          id: true,
          title: true,
          requesterUserId: true,
          assigneeUserId: true,
          assigneeDepartmentId: true,
        },
      })

      if (!task) {
        return reply.code(404).send({ message: 'Solicitud no encontrada' })
      }

      const canDeleteTask = request.authUser.role === Role.ADMIN || task.requesterUserId === request.authUser.sub

      if (!canDeleteTask) {
        return reply.code(403).send({ message: 'Sin permisos para eliminar esta solicitud' })
      }

      await fastify.prisma.internalTask.delete({
        where: { id: params.data.id },
      })

      await writeAuditLog(fastify, request.authUser.sub, 'internal-task', task.id, 'DELETE', task)

      return reply.code(204).send()
    }
  )
}
