import bcrypt from 'bcrypt'
import { Role } from '@prisma/client'
import type { FastifyPluginAsync } from 'fastify'
import { z } from 'zod'
import { ensureActiveBranch, ensureActiveDepartment, writeAuditLog } from '../crm/shared.js'

const createUserSchema = z.object({
  email: z.string().email().transform((value) => value.trim().toLowerCase()),
  password: z.string().min(8),
  fullName: z.string().min(2),
  role: z.nativeEnum(Role),
  departmentId: z.string().optional().nullable(),
  branchId: z.string().optional().nullable(),
})

const updateUserSchema = z.object({
  email: z.string().email().transform((value) => value.trim().toLowerCase()).optional(),
  fullName: z.string().min(2).optional(),
  role: z.nativeEnum(Role).optional(),
  departmentId: z.string().optional().nullable(),
  branchId: z.string().optional().nullable(),
  isActive: z.boolean().optional(),
  password: z.string().min(8).optional(),
})

function userSelect() {
  return {
    id: true,
    email: true,
    fullName: true,
    role: true,
    departmentId: true,
    department: { select: { id: true, key: true, name: true } },
    branchId: true,
    branch: { select: { id: true, key: true, name: true } },
    isActive: true,
    createdAt: true,
  }
}

export const userRoutes: FastifyPluginAsync = async (fastify) => {
  fastify.get(
    '/users/assignable',
    {
      preHandler: fastify.authorize([Role.ADMIN, Role.USER, Role.BRANCH_MANAGER, Role.READ_ONLY]),
    },
    async () => {
      const users = await fastify.prisma.user.findMany({
        where: {
          role: { in: [Role.ADMIN, Role.USER, Role.BRANCH_MANAGER] },
          isActive: true,
        },
        orderBy: { fullName: 'asc' },
        select: {
          id: true,
          email: true,
          fullName: true,
          role: true,
          departmentId: true,
          department: { select: { id: true, key: true, name: true } },
          branchId: true,
          branch: { select: { id: true, key: true, name: true } },
        },
      })

      return { users }
    }
  )

  fastify.get(
    '/users/branches',
    {
      preHandler: fastify.authorize([Role.ADMIN, Role.USER, Role.BRANCH_MANAGER, Role.READ_ONLY]),
    },
    async () => {
      const branches = await fastify.prisma.branch.findMany({
        where: { isActive: true },
        orderBy: { name: 'asc' },
        select: { id: true, key: true, name: true, isActive: true },
      })

      return { branches }
    }
  )

  fastify.get(
    '/users',
    {
      preHandler: fastify.authorize([Role.ADMIN]),
    },
    async () => {
      const users = await fastify.prisma.user.findMany({
        orderBy: { createdAt: 'desc' },
        select: {
          ...userSelect(),
        },
      })

      return { users }
    }
  )

  fastify.post(
    '/users',
    {
      preHandler: fastify.authorize([Role.ADMIN]),
    },
    async (request, reply) => {
      const parsed = createUserSchema.safeParse(request.body)

      if (!parsed.success) {
        return reply.code(400).send({
          message: 'Payload inválido',
          issues: parsed.error.flatten(),
        })
      }

      const existingUser = await fastify.prisma.user.findUnique({
        where: { email: parsed.data.email },
        select: { id: true },
      })

      if (existingUser) {
        return reply.code(409).send({ message: 'Ya existe un usuario con ese email' })
      }

      const passwordHash = await bcrypt.hash(parsed.data.password, 10)

      if (parsed.data.departmentId) {
        const department = await ensureActiveDepartment(fastify, parsed.data.departmentId)

        if (!department) {
          return reply.code(400).send({ message: 'Área inválida' })
        }
      }

      if (parsed.data.branchId) {
        const branch = await ensureActiveBranch(fastify, parsed.data.branchId)

        if (!branch) {
          return reply.code(400).send({ message: 'Sucursal inválida' })
        }
      }

      const user = await fastify.prisma.user.create({
        data: {
          email: parsed.data.email,
          fullName: parsed.data.fullName,
          passwordHash,
          role: parsed.data.role,
          departmentId: parsed.data.departmentId ?? null,
          branchId: parsed.data.branchId ?? null,
        },
        select: userSelect(),
      })

      await writeAuditLog(fastify, request.authUser.sub, 'user', user.id, 'CREATE', {
        email: user.email,
        fullName: user.fullName,
        role: user.role,
        departmentId: user.departmentId,
        branchId: user.branchId,
        isActive: user.isActive,
      })

      return reply.code(201).send({ user })
    }
  )

  fastify.patch(
    '/users/:id',
    {
      preHandler: fastify.authorize([Role.ADMIN]),
    },
    async (request, reply) => {
      const params = z.object({ id: z.string().min(1) }).safeParse(request.params)
      const parsed = updateUserSchema.safeParse(request.body)

      if (!params.success) {
        return reply.code(400).send({ message: 'Id inválido' })
      }

      if (!parsed.success) {
        return reply.code(400).send({
          message: 'Payload inválido',
          issues: parsed.error.flatten(),
        })
      }

      const existingUser = await fastify.prisma.user.findUnique({
        where: { id: params.data.id },
        select: {
          id: true,
          email: true,
          role: true,
          isActive: true,
        },
      })

      if (!existingUser) {
        return reply.code(404).send({ message: 'Usuario no encontrado' })
      }

      if (existingUser.id === request.authUser.sub && parsed.data.isActive === false) {
        return reply.code(400).send({ message: 'No podés desactivar tu propio usuario' })
      }

      if (parsed.data.email && parsed.data.email !== existingUser.email) {
        const emailOwner = await fastify.prisma.user.findUnique({
          where: { email: parsed.data.email },
          select: { id: true },
        })

        if (emailOwner && emailOwner.id !== existingUser.id) {
          return reply.code(409).send({ message: 'Ya existe un usuario con ese email' })
        }
      }

      if (parsed.data.departmentId) {
        const department = await ensureActiveDepartment(fastify, parsed.data.departmentId)

        if (!department) {
          return reply.code(400).send({ message: 'Área inválida' })
        }
      }

      if (parsed.data.branchId) {
        const branch = await ensureActiveBranch(fastify, parsed.data.branchId)

        if (!branch) {
          return reply.code(400).send({ message: 'Sucursal inválida' })
        }
      }

      const data = {
        ...(parsed.data.email ? { email: parsed.data.email } : {}),
        ...(parsed.data.fullName ? { fullName: parsed.data.fullName.trim() } : {}),
        ...(parsed.data.role ? { role: parsed.data.role } : {}),
        ...(parsed.data.departmentId !== undefined
          ? { departmentId: parsed.data.departmentId ?? null }
          : {}),
        ...(parsed.data.branchId !== undefined
          ? { branchId: parsed.data.branchId ?? null }
          : {}),
        ...(parsed.data.isActive !== undefined ? { isActive: parsed.data.isActive } : {}),
        ...(parsed.data.password
          ? { passwordHash: await bcrypt.hash(parsed.data.password, 10) }
          : {}),
      }

      const user = await fastify.prisma.user.update({
        where: { id: params.data.id },
        data,
        select: userSelect(),
      })

      await writeAuditLog(fastify, request.authUser.sub, 'user', user.id, 'UPDATE', {
        email: user.email,
        fullName: user.fullName,
        role: user.role,
        departmentId: user.departmentId,
        branchId: user.branchId,
        isActive: user.isActive,
        passwordChanged: Boolean(parsed.data.password),
      })

      return { user }
    }
  )
}
