import { z } from 'zod';
import { baseConfigSchema, loadConfig, secret } from '@ft/platform';

const flag = z
  .enum(['true', 'false'])
  .default('false')
  .transform((v) => v === 'true');

export const notificationsConfigSchema = baseConfigSchema.extend({
  SERVICE_NAME: z.string().min(1).default('notifications'),
  PORT: z.coerce.number().int().min(0).max(65535).default(4003),
  /** identity's /.well-known/jwks.json, used to verify access tokens. */
  JWKS_URL: z.string().url(),
  /** Shared HMAC secret for POST /internal/events (same value as the producers). */
  EVENT_SIGNING_SECRET: secret(32),
  /** Placeholder channels: log a structured record instead of sending email / SMS. */
  NOTIFY_EMAIL_LOG: flag,
  NOTIFY_SMS_LOG: flag,
});

export type NotificationsConfig = z.infer<typeof notificationsConfigSchema>;

export function loadNotificationsConfig(
  env: Record<string, string | undefined> = process.env,
): NotificationsConfig {
  return loadConfig(notificationsConfigSchema, env);
}
