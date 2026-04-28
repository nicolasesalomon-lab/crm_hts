import bcrypt from 'bcrypt'
import { Role } from '@prisma/client'
import type { FastifyPluginAsync } from 'fastify'
import { z } from 'zod'
import { writeAuditLog } from '../crm/shared.js'

const createUserSchema = z.object({
  email: z.string().email(),
  password: z.string().min(8),
  fullName: z.string().min(2),
  role: z.nativeEnum(Role),
})

const updateUserSchema = z.object({
  fullName: z.string().min(2).optional(),
  role: z.nativeEnum(Role).optional(),
  isActive: z.boolean().optional(),
  password: z.string().min(8).optional(),
})

export const userRoutes: FastifyPluginAsync = async (fastify) => {
  fastify.get(
    '/users/assignable',
    {
      preHandler: fastify.authorize([Role.ADMIN, Role.USER]),
    },
    async () => {
      const users = await fastify.prisma.user.findMany({
        where: {
          role: Role.USER,
          isActive: true,
        },
        orderBy: { fullName: 'asc' },
        select: {
          id: true,
          email: true,
          fullName: true,
          role: true,
        },
      })

      return { users }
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
          id: true,
          email: true,
          fullName: true,
          role: true,
          isActive: true,
          createdAt: true,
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

      const user = await fastify.prisma.user.create({
        data: {
          email: parsed.data.email,
          fullName: parsed.data.fullName,
          passwordHash,
          role: parsed.data.role,
        },
        select: {
          id: true,
          email: true,
          fullName: true,
          role: true,
          isActive: true,
          createdAt: true,
        },
      })

      await writeAuditLog(fastify, request.authUser.sub, 'user', user.id, 'CREATE', {
        email: user.email,
        fullName: user.fullName,
        role: user.role,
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

      const data = {
        ...(parsed.data.fullName ? { fullName: parsed.data.fullName.trim() } : {}),
        ...(parsed.data.role ? { role: parsed.data.role } : {}),
        ...(parsed.data.isActive !== undefined ? { isActive: parsed.data.isActive } : {}),
        ...(parsed.data.password
          ? { passwordHash: await bcrypt.hash(parsed.data.password, 10) }
          : {}),
      }

      const user = await fastify.prisma.user.update({
        where: { id: params.data.id },
        data,
        select: {
          id: true,
          email: true,
          fullName: true,
          role: true,
          isActive: true,
          createdAt: true,
        },
      })

      await writeAuditLog(fastify, request.authUser.sub, 'user', user.id, 'UPDATE', {
        fullName: user.fullName,
        role: user.role,
        isActive: user.isActive,
        passwordChanged: Boolean(parsed.data.password),
      })

      return { user }
    }
  )
}
