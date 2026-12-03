import { z } from 'zod';
import { AUTH_MODES } from '@openboard/shared';

export const envSchema = z.object({
  NODE_ENV: z.enum(['development', 'test', 'production']).default('development'),
  API_PORT: z.coerce.number().int().positive().default(4000),
  WEB_URL: z.string().url().default('http://localhost:3000'),
  AUTH_MODE: z.enum(AUTH_MODES).default('dev'),
  AUTH_COOKIE_NAME: z.string().min(1).default('ob_session'),
  AUTH_COOKIE_SECRET: z
    .string()
    .min(16, 'AUTH_COOKIE_SECRET must be at least 16 characters'),
  AUTH_SESSION_TTL_SECONDS: z.coerce
    .number()
    .int()
    .positive()
    .default(60 * 60 * 24 * 7),
  DATABASE_URL: z.string().min(1),
  REDIS_URL: z.string().min(1).default('redis://localhost:6379'),
  S3_ENDPOINT: z.string().url().optional(),
  S3_REGION: z.string().default('us-east-1'),
  S3_BUCKET: z.string().min(1).default('openboard-attachments'),
  S3_ACCESS_KEY_ID: z.string().min(1).default('openboard_minio'),
  S3_SECRET_ACCESS_KEY: z.string().min(1).default('openboard_minio_secret'),
  S3_FORCE_PATH_STYLE: z
    .string()
    .default('true')
    .transform((v) => v === 'true'),
});

export type EnvConfig = z.infer<typeof envSchema>;

export function validateEnv(raw: Record<string, unknown>): EnvConfig {
  const result = envSchema.safeParse(raw);
  if (!result.success) {
    const formatted = result.error.issues
      .map((issue) => `${issue.path.join('.')}: ${issue.message}`)
      .join('; ');
    throw new Error(`Invalid environment configuration: ${formatted}`);
  }
  return result.data;
}
