import 'dotenv/config'
import { z } from 'zod'

const envSchema = z
  .object({
    DATABASE_URL: z.string().min(1),
    JWT_SECRET: z.string().min(16),
    HOST: z.string().default('0.0.0.0'),
    PORT: z.coerce.number().int().positive().default(4000),
    ACCESS_TOKEN_TTL: z.string().default('8h'),
    APP_BASE_URL: z.string().url().default('http://localhost:5173'),
    ATTACHMENT_STORAGE_PROVIDER: z.enum(['LOCAL', 'GOOGLE_DRIVE']).default('LOCAL'),
    LOCAL_UPLOAD_DIR: z.string().min(1).default('uploads/evidence'),
    UPLOAD_MAX_BYTES: z.coerce.number().int().positive().default(10 * 1024 * 1024),
    GOOGLE_DRIVE_FOLDER_ID: z.string().min(1).optional(),
    GOOGLE_DRIVE_SERVICE_ACCOUNT_JSON: z.string().min(1).optional(),
    PASSWORD_RESET_ENABLED: z
      .enum(['true', 'false'])
      .optional()
      .transform((value) => value === 'true'),
    SMTP_HOST: z.string().min(1).optional(),
    SMTP_PORT: z.coerce.number().int().positive().default(587),
    SMTP_SECURE: z
      .enum(['true', 'false'])
      .optional()
      .transform((value) => value === 'true'),
    SMTP_STARTTLS: z
      .enum(['true', 'false'])
      .optional()
      .transform((value) => value !== 'false'),
    SMTP_USER: z.string().min(1).optional(),
    SMTP_PASS: z.string().min(1).optional(),
    SMTP_FROM_EMAIL: z.string().email().optional(),
    SMTP_FROM_NAME: z.string().min(1).optional(),
  })
  .superRefine((data, ctx) => {
    if (!data.SMTP_HOST) {
      return
    }

    if (!data.SMTP_USER) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ['SMTP_USER'],
        message: 'SMTP_USER es obligatorio cuando SMTP_HOST está configurado',
      })
    }

    if (!data.SMTP_PASS) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ['SMTP_PASS'],
        message: 'SMTP_PASS es obligatorio cuando SMTP_HOST está configurado',
      })
    }

    if (!data.SMTP_FROM_EMAIL) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ['SMTP_FROM_EMAIL'],
        message: 'SMTP_FROM_EMAIL es obligatorio cuando SMTP_HOST está configurado',
      })
    }
  })

export const env = envSchema.parse(process.env)
