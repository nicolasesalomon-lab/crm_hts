import { Prisma, ProjectStatus, Role } from '@prisma/client'
import type { FastifyPluginAsync } from 'fastify'
import {
  activeOpportunityStages,
  hasGlobalReadAccess,
} from '../crm/shared.js'

type AuthUser = {
  sub: string
  role: Role
  branchId?: string | null
}

function opportunityAccessWhere(authUser: AuthUser): Prisma.OpportunityWhereInput {
  if (hasGlobalReadAccess(authUser.role)) {
    return {}
  }

  if (authUser.role === Role.BRANCH_MANAGER && authUser.branchId) {
    return { branchId: authUser.branchId }
  }

  return {
    OR: [
      { ownerUserId: authUser.sub },
      { collaborators: { some: { userId: authUser.sub } } },
    ],
  }
}

function projectAccessWhere(authUser: AuthUser): Prisma.ProjectWhereInput {
  if (hasGlobalReadAccess(authUser.role)) {
    return {}
  }

  if (authUser.role === Role.BRANCH_MANAGER && authUser.branchId) {
    return { branchId: authUser.branchId }
  }

  return {
    OR: [
      { ownerUserId: authUser.sub },
      { collaborators: { some: { userId: authUser.sub } } },
    ],
  }
}

function andOpportunityWhere(
  ...filters: Prisma.OpportunityWhereInput[]
): Prisma.OpportunityWhereInput {
  const conditions = filters.filter((filter) => Object.keys(filter).length > 0)

  return conditions.length > 0 ? { AND: conditions } : {}
}

function andProjectWhere(...filters: Prisma.ProjectWhereInput[]): Prisma.ProjectWhereInput {
  const conditions = filters.filter((filter) => Object.keys(filter).length > 0)

  return conditions.length > 0 ? { AND: conditions } : {}
}

function toNumberValue(value: number | string | Prisma.Decimal | null | undefined) {
  if (value === null || value === undefined) {
    return 0
  }

  return Number(value)
}

function startOfToday() {
  const now = new Date()
  return new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate()))
}

export const dashboardRoutes: FastifyPluginAsync = async (fastify) => {
  fastify.get(
    '/dashboard/metrics',
    {
      preHandler: fastify.authorize([Role.ADMIN, Role.USER, Role.BRANCH_MANAGER, Role.READ_ONLY]),
    },
    async (request) => {
      const opportunityScope = opportunityAccessWhere(request.authUser)
      const projectScope = projectAccessWhere(request.authUser)
      const activeOpportunityWhere = andOpportunityWhere(opportunityScope, {
        lostAt: null,
        project: null,
        stage: { in: [...activeOpportunityStages] },
      })
      const lostOpportunityWhere = andOpportunityWhere(opportunityScope, {
        lostAt: { not: null },
      })
      const wonProjectWhere = andProjectWhere(projectScope, {
        status: ProjectStatus.CERRADO_COBRADO,
      })

      const [contacts, activeOpportunities, lostCount, wonCount] = await Promise.all([
        fastify.prisma.contact.findMany({
          select: {
            id: true,
            company: {
              select: {
                segment: true,
              },
            },
          },
        }),
        fastify.prisma.opportunity.findMany({
          where: activeOpportunityWhere,
          orderBy: [{ weightedAmount: 'desc' }, { updatedAt: 'desc' }],
          include: {
            company: {
              select: {
                name: true,
              },
            },
            ownerUser: {
              select: {
                fullName: true,
              },
            },
            contacts: {
              select: {
                contactId: true,
              },
            },
          },
        }),
        fastify.prisma.opportunity.count({
          where: lostOpportunityWhere,
        }),
        fastify.prisma.project.count({
          where: wonProjectWhere,
        }),
      ])

      const contactIds = new Set(contacts.map((contact) => contact.id))
      const opportunityContactIds = new Set<string>()

      for (const opportunity of activeOpportunities) {
        if (opportunity.contactId) {
          opportunityContactIds.add(opportunity.contactId)
        }

        for (const link of opportunity.contacts) {
          opportunityContactIds.add(link.contactId)
        }
      }

      const leadsConOportunidad = Array.from(opportunityContactIds).filter((contactId) =>
        contactIds.has(contactId)
      ).length
      const scoreValues = activeOpportunities.map((opportunity) => opportunity.score)
      const valorPipeline = activeOpportunities.reduce(
        (sum, opportunity) => sum + toNumberValue(opportunity.potentialValue),
        0
      )
      const montoPonderado = activeOpportunities.reduce(
        (sum, opportunity) => sum + toNumberValue(opportunity.weightedAmount),
        0
      )
      const today = startOfToday()
      const vencidas = activeOpportunities.filter(
        (opportunity) => opportunity.nextActionDate && opportunity.nextActionDate < today
      ).length
      const segmentCounts = contacts.reduce<Record<string, number>>((acc, contact) => {
        const segment = contact.company.segment?.trim() || 'Otros'
        acc[segment] = (acc[segment] ?? 0) + 1
        return acc
      }, {})
      const topSegmento =
        Object.entries(segmentCounts).sort((left, right) => right[1] - left[1])[0]?.[0] ?? '-'
      const topOpportunity = activeOpportunities[0] ?? null
      const oportunidadesCerradas = wonCount + lostCount

      return {
        metrics: {
          leadsTotales: contacts.length,
          leadsActivos: opportunityContactIds.size,
          leadsConOportunidad,
          leadsSinOportunidad: Math.max(0, contacts.length - leadsConOportunidad),
          oportunidadesPipeline: activeOpportunities.length,
          oportunidadesAbiertas: activeOpportunities.length,
          oportunidadesGanadas: wonCount,
          oportunidadesPerdidas: lostCount,
          tasaCierre:
            oportunidadesCerradas > 0 ? Math.round((wonCount / oportunidadesCerradas) * 100) : 0,
          valorPipeline,
          montoPonderado,
          vencidas,
          topSegmento,
          scorePromedio:
            scoreValues.length > 0
              ? Math.round(scoreValues.reduce((sum, score) => sum + score, 0) / scoreValues.length)
              : 0,
          scoreMaximo: scoreValues.length > 0 ? Math.max(...scoreValues) : 0,
          topOportunidad: topOpportunity?.company.name ?? '-',
        },
        topOpportunity: topOpportunity
          ? {
              id: topOpportunity.id,
              title: topOpportunity.title,
              companyName: topOpportunity.company.name,
              stage: topOpportunity.stage,
              amount: toNumberValue(topOpportunity.potentialValue),
              weightedAmount: toNumberValue(topOpportunity.weightedAmount),
              ownerName: topOpportunity.ownerUser?.fullName ?? null,
            }
          : null,
      }
    }
  )
}
