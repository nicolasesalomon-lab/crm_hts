import type { FastifyInstance } from 'fastify'
import { z } from 'zod'

export const ACTIVITY_CATALOG_KEY = 'activity_catalog'

const catalogItemSchema = z
  .string()
  .trim()
  .min(2)
  .max(80)
  .transform((value) => value.replace(/\s+/g, ' '))

export const activityCatalogSchema = z.object({
  media: z.array(catalogItemSchema).min(1).max(50),
  reasons: z.array(catalogItemSchema).min(1).max(50),
})

export type ActivityCatalog = z.infer<typeof activityCatalogSchema>

export const defaultActivityCatalog: ActivityCatalog = {
  media: [
    'Email',
    'Teléfono',
    'WhatsApp',
    'Reunión presencial',
    'Reunión virtual',
    'LinkedIn',
    'Otro',
  ],
  reasons: [
    'Primer contacto',
    'Seguimiento comercial',
    'Seguimiento de propuesta',
    'Agendar visita',
    'Validación técnica',
    'Validación de precio',
    'Validación de plazo',
    'Negociación en curso',
    'Coordinación de entrega',
    'Cobro/facturación',
    'Postventa',
    'Reclamo/incidencia',
    'Otro',
  ],
}

function uniqueCatalogItems(values: string[]) {
  return Array.from(new Set(values.map((value) => value.trim()).filter(Boolean)))
}

export function normalizeActivityCatalog(input: Partial<ActivityCatalog>) {
  return activityCatalogSchema.parse({
    media: uniqueCatalogItems(input.media ?? defaultActivityCatalog.media),
    reasons: uniqueCatalogItems(input.reasons ?? defaultActivityCatalog.reasons),
  })
}

export async function getActivityCatalog(fastify: FastifyInstance) {
  const setting = await fastify.prisma.systemSetting.findUnique({
    where: { key: ACTIVITY_CATALOG_KEY },
    select: { value: true },
  })

  const parsed = activityCatalogSchema.partial().safeParse(setting?.value ?? {})

  if (!parsed.success) {
    return defaultActivityCatalog
  }

  return normalizeActivityCatalog({
    ...defaultActivityCatalog,
    ...parsed.data,
  })
}
