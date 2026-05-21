import bcrypt from 'bcrypt'
import crypto from 'node:crypto'
import type { FastifyPluginAsync } from 'fastify'
import { z } from 'zod'
import { env } from '../../config/env.js'
import { isSmtpConfigured, renderPasswordResetEmail, sendMail } from '../../lib/mailer.js'
import { writeAuditLog } from '../crm/shared.js'

const loginSchema = z.object({
  email: z.string().email(),
  password: z.string().min(8),
})

const passwordResetRequestSchema = z.object({
  email: z.string().email(),
})

const passwordResetTokenSchema = z.object({
  token: z.string().min(32),
})

const passwordResetConfirmSchema = z
  .object({
    token: z.string().min(32),
    password: z.string().min(8),
    confirmPassword: z.string().min(8),
  })
  .refine((data) => data.password === data.confirmPassword, {
    message: 'Las contraseñas no coinciden',
    path: ['confirmPassword'],
  })

const PASSWORD_RESET_TTL_MS = 1000 * 60 * 60

function hashResetToken(token: string) {
  return crypto.createHash('sha256').update(token).digest('hex')
}

function shouldExposeResetToken() {
  return process.env.NODE_ENV !== 'production' && !isSmtpConfigured()
}

export const authRoutes: FastifyPluginAsync = async (fastify) => {
  const passwordResetDisabledResponse = { message: 'La recuperación de contraseña está deshabilitada temporalmente.' } as const

  function publicUser(user: {
    id: string
    email: string
    fullName: string
    role: string
    departmentId?: string | null
    department?: { id: string; key: string; name: string } | null
    branchId?: string | null
    branch?: { id: string; key: string; name: string } | null
  }) {
    return {
      id: user.id,
      email: user.email,
      fullName: user.fullName,
      role: user.role,
      departmentId: user.departmentId ?? null,
      department: user.department ?? null,
      branchId: user.branchId ?? null,
      branch: user.branch ?? null,
    }
  }

  fastify.post('/auth/login', async (request, reply) => {
    const parsed = loginSchema.safeParse(request.body)

    if (!parsed.success) {
      return reply.code(400).send({
        message: 'Payload inválido',
        issues: parsed.error.flatten(),
      })
    }

    const user = await fastify.prisma.user.findUnique({
      where: { email: parsed.data.email },
      include: {
        department: { select: { id: true, key: true, name: true } },
        branch: { select: { id: true, key: true, name: true } },
      },
    })

    if (!user || !user.isActive) {
      return reply.code(401).send({ message: 'Credenciales inválidas' })
    }

    const isValidPassword = await bcrypt.compare(parsed.data.password, user.passwordHash)

    if (!isValidPassword) {
      return reply.code(401).send({ message: 'Credenciales inválidas' })
    }

    const accessToken = await reply.jwtSign({
      sub: user.id,
      email: user.email,
      role: user.role,
      departmentId: user.departmentId,
      branchId: user.branchId,
    })

    return {
      accessToken,
      user: publicUser(user),
    }
  })

  fastify.get(
    '/auth/me',
    {
      preHandler: fastify.authenticate,
    },
    async (request) => {
      const user = await fastify.prisma.user.findUnique({
        where: { id: request.authUser.sub },
        select: {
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
        },
      })

      return { user: user ? publicUser(user) : null }
    }
  )

  fastify.post('/auth/password-reset/request', async (request, reply) => {
    if (!env.PASSWORD_RESET_ENABLED) {
      return reply.code(403).send(passwordResetDisabledResponse)
    }

    const parsed = passwordResetRequestSchema.safeParse(request.body)

    if (!parsed.success) {
      return reply.code(400).send({
        message: 'Payload inválido',
        issues: parsed.error.flatten(),
      })
    }

    const genericResponse = {
      message: 'Si existe una cuenta con ese email, generamos un enlace de recuperación.',
    }

    const user = await fastify.prisma.user.findUnique({
      where: { email: parsed.data.email.toLowerCase() },
      select: {
        id: true,
        email: true,
        fullName: true,
        isActive: true,
      },
    })

    if (!user || !user.isActive) {
      return genericResponse
    }

    const rawToken = crypto.randomBytes(32).toString('hex')
    const tokenHash = hashResetToken(rawToken)
    const expiresAt = new Date(Date.now() + PASSWORD_RESET_TTL_MS)

    await fastify.prisma.$transaction([
      fastify.prisma.passwordResetToken.updateMany({
        where: {
          userId: user.id,
          usedAt: null,
        },
        data: {
          usedAt: new Date(),
        },
      }),
      fastify.prisma.passwordResetToken.create({
        data: {
          userId: user.id,
          tokenHash,
          expiresAt,
        },
      }),
    ])

    await writeAuditLog(fastify, null, 'password-reset', user.id, 'REQUEST', {
      email: user.email,
      expiresAt: expiresAt.toISOString(),
    })

    const resetUrl = new URL(`/reset-password?token=${rawToken}`, env.APP_BASE_URL).toString()
    fastify.log.info({ email: user.email, resetUrl }, 'Password reset token generated')

    if (isSmtpConfigured()) {
      try {
        const template = renderPasswordResetEmail({
          fullName: user.fullName,
          resetUrl,
          expiresAt: expiresAt.toISOString(),
        })

        await sendMail({
          to: user.email,
          subject: template.subject,
          text: template.text,
          html: template.html,
        })
      } catch (error) {
        fastify.log.error({ error, email: user.email }, 'Password reset email failed')
        return reply.code(502).send({ message: 'No se pudo enviar el correo de recuperación' })
      }
    }

    return {
      ...genericResponse,
      ...(shouldExposeResetToken()
        ? {
            resetToken: rawToken,
            resetUrl,
            expiresAt: expiresAt.toISOString(),
          }
        : {}),
    }
  })

  fastify.get('/auth/password-reset/validate', async (request, reply) => {
    if (!env.PASSWORD_RESET_ENABLED) {
      return reply.code(403).send(passwordResetDisabledResponse)
    }

    const parsed = passwordResetTokenSchema.safeParse(request.query)

    if (!parsed.success) {
      return reply.code(400).send({
        message: 'Token inválido',
        issues: parsed.error.flatten(),
      })
    }

    const tokenHash = hashResetToken(parsed.data.token)
    const resetToken = await fastify.prisma.passwordResetToken.findFirst({
      where: {
        tokenHash,
        usedAt: null,
        expiresAt: {
          gt: new Date(),
        },
      },
      include: {
        user: {
          select: {
            email: true,
            isActive: true,
          },
        },
      },
    })

    if (!resetToken || !resetToken.user.isActive) {
      return reply.code(400).send({ message: 'El enlace de recuperación es inválido o expiró' })
    }

    return {
      valid: true,
      email: resetToken.user.email,
      expiresAt: resetToken.expiresAt.toISOString(),
    }
  })

  fastify.post('/auth/password-reset/confirm', async (request, reply) => {
    if (!env.PASSWORD_RESET_ENABLED) {
      return reply.code(403).send(passwordResetDisabledResponse)
    }

    const parsed = passwordResetConfirmSchema.safeParse(request.body)

    if (!parsed.success) {
      return reply.code(400).send({
        message: 'Payload inválido',
        issues: parsed.error.flatten(),
      })
    }

    const tokenHash = hashResetToken(parsed.data.token)
    const resetToken = await fastify.prisma.passwordResetToken.findFirst({
      where: {
        tokenHash,
        usedAt: null,
        expiresAt: {
          gt: new Date(),
        },
      },
      include: {
        user: {
          select: {
            id: true,
            email: true,
            isActive: true,
          },
        },
      },
    })

    if (!resetToken || !resetToken.user.isActive) {
      return reply.code(400).send({ message: 'El enlace de recuperación es inválido o expiró' })
    }

    const passwordHash = await bcrypt.hash(parsed.data.password, 10)
    const now = new Date()

    await fastify.prisma.$transaction([
      fastify.prisma.user.update({
        where: { id: resetToken.user.id },
        data: {
          passwordHash,
        },
      }),
      fastify.prisma.passwordResetToken.update({
        where: { id: resetToken.id },
        data: {
          usedAt: now,
        },
      }),
      fastify.prisma.passwordResetToken.updateMany({
        where: {
          userId: resetToken.user.id,
          usedAt: null,
          id: {
            not: resetToken.id,
          },
        },
        data: {
          usedAt: now,
        },
      }),
    ])

    await writeAuditLog(fastify, null, 'user', resetToken.user.id, 'PASSWORD_RESET', {
      email: resetToken.user.email,
    })

    return { message: 'Contraseña actualizada correctamente' }
  })
}
