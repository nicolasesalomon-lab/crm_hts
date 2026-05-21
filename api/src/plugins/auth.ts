import fp from 'fastify-plugin'
import fastifyJwt from '@fastify/jwt'
import type { Role } from '@prisma/client'
import { env } from '../config/env.js'

type AuthUser = {
  sub: string
  email: string
  role: Role
  departmentId: string | null
  branchId?: string | null
}

declare module '@fastify/jwt' {
  interface FastifyJWT {
    payload: AuthUser
    user: AuthUser
  }
}

declare module 'fastify' {
  interface FastifyRequest {
    authUser: AuthUser
  }

  interface FastifyInstance {
    authenticate: (request: import('fastify').FastifyRequest, reply: import('fastify').FastifyReply) => Promise<void>
    authorize: (roles: Role[]) => (request: import('fastify').FastifyRequest, reply: import('fastify').FastifyReply) => Promise<void>
  }
}

export const authPlugin = fp(async (fastify) => {
  await fastify.register(fastifyJwt, {
    secret: env.JWT_SECRET,
  })

  fastify.decorate('authenticate', async (request, reply) => {
    try {
      const payload = await request.jwtVerify<AuthUser>()
      const user = await fastify.prisma.user.findUnique({
        where: { id: payload.sub },
        select: {
          id: true,
          email: true,
          role: true,
          departmentId: true,
          branchId: true,
          isActive: true,
        },
      })

      if (!user?.isActive) {
        reply.code(401).send({ message: 'No autenticado' })
        return
      }

      request.authUser = {
        sub: user.id,
        email: user.email,
        role: user.role,
        departmentId: user.departmentId,
        branchId: user.branchId,
      }
    } catch {
      reply.code(401).send({ message: 'No autenticado' })
    }
  })

  fastify.decorate('authorize', (roles: Role[]) => {
    return async (request, reply) => {
      await fastify.authenticate(request, reply)

      if (reply.sent) {
        return
      }

      if (!roles.includes(request.authUser.role)) {
        reply.code(403).send({ message: 'Sin permisos suficientes' })
      }
    }
  })
})
