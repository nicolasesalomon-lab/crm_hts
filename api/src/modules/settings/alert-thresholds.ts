import type { FastifyInstance } from 'fastify'
import { z } from 'zod'

export const ALERT_THRESHOLDS_KEY = 'alert_thresholds'

export const alertThresholdsSchema = z.object({
  taskDueSoonDays: z.coerce.number().int().min(0).max(60),
  commitmentDueSoonDays: z.coerce.number().int().min(0).max(60),
  opportunityStaleDays: z.coerce.number().int().min(1).max(365),
  projectNoActivityDays: z.coerce.number().int().min(1).max(365),
  finalizedCollectionDays: z.coerce.number().int().min(0).max(365),
})

export type AlertThresholds = z.infer<typeof alertThresholdsSchema>

export const defaultAlertThresholds: AlertThresholds = {
  taskDueSoonDays: 7,
  commitmentDueSoonDays: 7,
  opportunityStaleDays: 30,
  projectNoActivityDays: 14,
  finalizedCollectionDays: 0,
}

export async function getAlertThresholds(fastify: FastifyInstance) {
  const setting = await fastify.prisma.systemSetting.findUnique({
    where: { key: ALERT_THRESHOLDS_KEY },
    select: { value: true },
  })

  const parsed = alertThresholdsSchema.partial().safeParse(setting?.value ?? {})

  if (!parsed.success) {
    return defaultAlertThresholds
  }

  return {
    ...defaultAlertThresholds,
    ...parsed.data,
  }
}
