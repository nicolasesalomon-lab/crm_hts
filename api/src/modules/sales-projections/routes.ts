import { Prisma, Role, SalesProjectionStatus } from '@prisma/client'
import type { FastifyPluginAsync } from 'fastify'
import { z } from 'zod'
import { mutationRoles, normalizeOptionalText, writeAuditLog } from '../crm/shared.js'

const projectionPlanBodySchema = z.object({
  year: z.coerce.number().int().min(2000).max(2100),
  baseYear: z.coerce.number().int().min(2000).max(2100),
  globalIncreasePct: z.coerce.number().min(-100).max(1000).optional(),
})

const projectionPlanPatchSchema = z.object({
  globalIncreasePct: z.coerce.number().min(-100).max(1000).optional(),
  status: z.nativeEnum(SalesProjectionStatus).optional(),
})

const projectionLinePatchSchema = z.object({
  overrideIncreasePct: z.coerce.number().min(-100).max(1000).optional().nullable(),
  notes: z.string().optional().nullable(),
})

function yearRange(year: number) {
  return {
    gte: new Date(Date.UTC(year, 0, 1)),
    lt: new Date(Date.UTC(year + 1, 0, 1)),
  }
}

function projectAmount(value: Prisma.Decimal, increasePct: Prisma.Decimal) {
  return value.plus(value.mul(increasePct).div(100)).toDecimalPlaces(2)
}

function computeProjectionAmounts(params: {
  baseAmountNet: Prisma.Decimal
  baseAmountGross: Prisma.Decimal
  globalIncreasePct: Prisma.Decimal
  overrideIncreasePct?: Prisma.Decimal | null
}) {
  const effectiveIncrease = params.overrideIncreasePct ?? params.globalIncreasePct

  return {
    projectedAmountNet: projectAmount(params.baseAmountNet, effectiveIncrease),
    projectedAmountGross: projectAmount(params.baseAmountGross, effectiveIncrease),
  }
}

function planInclude() {
  return {
    createdByUser: { select: { id: true, fullName: true, email: true } },
    lines: {
      orderBy: [{ company: { name: 'asc' } }, { currency: 'asc' }],
      include: {
        company: { select: { id: true, name: true, segment: true, province: true, city: true } },
      },
    },
  } satisfies Prisma.SalesProjectionPlanInclude
}

export const salesProjectionRoutes: FastifyPluginAsync = async (fastify) => {
  fastify.get(
    '/sales-projections',
    {
      preHandler: fastify.authorize([Role.ADMIN, Role.USER, Role.READ_ONLY]),
    },
    async () => {
      const plans = await fastify.prisma.salesProjectionPlan.findMany({
        orderBy: [{ year: 'desc' }],
        include: {
          createdByUser: { select: { id: true, fullName: true, email: true } },
          _count: { select: { lines: true } },
        },
      })

      return { plans }
    }
  )

  fastify.get(
    '/sales-projections/:id',
    {
      preHandler: fastify.authorize([Role.ADMIN, Role.USER, Role.READ_ONLY]),
    },
    async (request, reply) => {
      const params = z.object({ id: z.string().min(1) }).safeParse(request.params)

      if (!params.success) {
        return reply.code(400).send({ message: 'Id inválido' })
      }

      const plan = await fastify.prisma.salesProjectionPlan.findUnique({
        where: { id: params.data.id },
        include: planInclude(),
      })

      if (!plan) {
        return reply.code(404).send({ message: 'Proyección no encontrada' })
      }

      return { plan }
    }
  )

  fastify.post(
    '/sales-projections/generate',
    {
      preHandler: fastify.authorize(mutationRoles),
    },
    async (request, reply) => {
      const parsed = projectionPlanBodySchema.safeParse(request.body)

      if (!parsed.success) {
        return reply.code(400).send({
          message: 'Payload inválido',
          issues: parsed.error.flatten(),
        })
      }

      const globalIncreasePct = new Prisma.Decimal(parsed.data.globalIncreasePct ?? 0)
      const range = yearRange(parsed.data.baseYear)

      const baseRows = await fastify.prisma.project.groupBy({
        by: ['companyId', 'currency'],
        where: {
          status: 'CERRADO_COBRADO',
          OR: [{ collectedAt: range }, { closedAt: range }],
        },
        _sum: {
          amountNet: true,
          amountGross: true,
        },
      })

      const plan = await fastify.prisma.$transaction(async (tx) => {
        const savedPlan = await tx.salesProjectionPlan.upsert({
          where: { year: parsed.data.year },
          update: {
            baseYear: parsed.data.baseYear,
            globalIncreasePct,
            createdByUserId: request.authUser.sub,
          },
          create: {
            year: parsed.data.year,
            baseYear: parsed.data.baseYear,
            globalIncreasePct,
            createdByUserId: request.authUser.sub,
          },
        })

        await tx.salesProjectionLine.deleteMany({
          where: { planId: savedPlan.id },
        })

        if (baseRows.length > 0) {
          await tx.salesProjectionLine.createMany({
            data: baseRows.map((row) => {
              const baseAmountNet = row._sum.amountNet ?? new Prisma.Decimal(0)
              const baseAmountGross = row._sum.amountGross ?? new Prisma.Decimal(0)
              const projected = computeProjectionAmounts({
                baseAmountNet,
                baseAmountGross,
                globalIncreasePct,
              })

              return {
                planId: savedPlan.id,
                companyId: row.companyId,
                currency: row.currency,
                baseAmountNet,
                baseAmountGross,
                globalIncreasePct,
                ...projected,
              }
            }),
          })
        }

        return tx.salesProjectionPlan.findUniqueOrThrow({
          where: { id: savedPlan.id },
          include: planInclude(),
        })
      })

      await writeAuditLog(
        fastify,
        request.authUser.sub,
        'sales-projection',
        plan.id,
        'GENERATE',
        parsed.data
      )

      return reply.code(201).send({ plan })
    }
  )

  fastify.patch(
    '/sales-projections/:id',
    {
      preHandler: fastify.authorize(mutationRoles),
    },
    async (request, reply) => {
      const params = z.object({ id: z.string().min(1) }).safeParse(request.params)
      const parsed = projectionPlanPatchSchema.safeParse(request.body)

      if (!params.success) {
        return reply.code(400).send({ message: 'Id inválido' })
      }

      if (!parsed.success) {
        return reply.code(400).send({
          message: 'Payload inválido',
          issues: parsed.error.flatten(),
        })
      }

      const existingPlan = await fastify.prisma.salesProjectionPlan.findUnique({
        where: { id: params.data.id },
        include: { lines: true },
      })

      if (!existingPlan) {
        return reply.code(404).send({ message: 'Proyección no encontrada' })
      }

      const nextGlobalIncreasePct =
        parsed.data.globalIncreasePct !== undefined
          ? new Prisma.Decimal(parsed.data.globalIncreasePct)
          : existingPlan.globalIncreasePct

      await fastify.prisma.$transaction(async (tx) => {
        await tx.salesProjectionPlan.update({
          where: { id: existingPlan.id },
          data: {
            ...(parsed.data.globalIncreasePct !== undefined
              ? { globalIncreasePct: nextGlobalIncreasePct }
              : {}),
            ...(parsed.data.status ? { status: parsed.data.status } : {}),
          },
        })

        if (parsed.data.globalIncreasePct !== undefined) {
          for (const line of existingPlan.lines) {
            const projected = computeProjectionAmounts({
              baseAmountNet: line.baseAmountNet,
              baseAmountGross: line.baseAmountGross,
              globalIncreasePct: nextGlobalIncreasePct,
              overrideIncreasePct: line.overrideIncreasePct,
            })

            await tx.salesProjectionLine.update({
              where: { id: line.id },
              data: {
                globalIncreasePct: nextGlobalIncreasePct,
                ...projected,
              },
            })
          }
        }
      })

      const plan = await fastify.prisma.salesProjectionPlan.findUnique({
        where: { id: existingPlan.id },
        include: planInclude(),
      })

      await writeAuditLog(
        fastify,
        request.authUser.sub,
        'sales-projection',
        existingPlan.id,
        'UPDATE',
        parsed.data
      )

      return { plan }
    }
  )

  fastify.patch(
    '/sales-projections/:planId/lines/:lineId',
    {
      preHandler: fastify.authorize(mutationRoles),
    },
    async (request, reply) => {
      const params = z
        .object({ planId: z.string().min(1), lineId: z.string().min(1) })
        .safeParse(request.params)
      const parsed = projectionLinePatchSchema.safeParse(request.body)

      if (!params.success) {
        return reply.code(400).send({ message: 'Id inválido' })
      }

      if (!parsed.success) {
        return reply.code(400).send({
          message: 'Payload inválido',
          issues: parsed.error.flatten(),
        })
      }

      const line = await fastify.prisma.salesProjectionLine.findFirst({
        where: { id: params.data.lineId, planId: params.data.planId },
        include: { plan: true },
      })

      if (!line) {
        return reply.code(404).send({ message: 'Línea de proyección no encontrada' })
      }

      const overrideIncreasePct =
        parsed.data.overrideIncreasePct !== undefined && parsed.data.overrideIncreasePct !== null
          ? new Prisma.Decimal(parsed.data.overrideIncreasePct)
          : null
      const projected = computeProjectionAmounts({
        baseAmountNet: line.baseAmountNet,
        baseAmountGross: line.baseAmountGross,
        globalIncreasePct: line.plan.globalIncreasePct,
        overrideIncreasePct,
      })

      const updatedLine = await fastify.prisma.salesProjectionLine.update({
        where: { id: line.id },
        data: {
          ...(parsed.data.overrideIncreasePct !== undefined ? { overrideIncreasePct } : {}),
          ...(parsed.data.notes !== undefined ? { notes: normalizeOptionalText(parsed.data.notes) } : {}),
          ...projected,
        },
        include: {
          company: { select: { id: true, name: true, segment: true, province: true, city: true } },
        },
      })

      await writeAuditLog(
        fastify,
        request.authUser.sub,
        'sales-projection-line',
        line.id,
        'UPDATE',
        parsed.data
      )

      return { line: updatedLine }
    }
  )
}
