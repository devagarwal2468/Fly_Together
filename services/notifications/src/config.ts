import { z } from 'zod';
import {
  baseConfigSchema,
  eventKeyIssues,
  eventVerifyKeysEnv,
  loadConfig,
  resolveEventVerifyKeys,
  secret,
} from '@ft/platform';

/** Producers whose events notifications consumes. */
export const CONSUMES_FROM = ['identity', 'groups'] as const;

const flag = z
  .enum(['true', 'false'])
  .default('false')
  .transform((v) => v === 'true');

export const notificationsConfigSchema = baseConfigSchema
  .extend({
    SERVICE_NAME: z.string().min(1).default('notifications'),
    PORT: z.coerce.number().int().min(0).max(65535).default(4003),
    /** identity's /.well-known/jwks.json, used to verify access tokens. */
    JWKS_URL: z.string().url(),
    /** `identity:<identity's key>,groups:<groups' key>` (F9: one key per producer). */
    EVENT_VERIFY_KEYS: eventVerifyKeysEnv,
    /**
     * Development only: the old single secret shared by every service, used for every producer
     * when EVENT_VERIFY_KEYS is empty. Notifications produces no events, so it needs no key of its own.
     */
    EVENT_SIGNING_SECRET: secret(32).optional(),
    /** Placeholder channels: log a structured record instead of sending email / SMS. */
    NOTIFY_EMAIL_LOG: flag,
    NOTIFY_SMS_LOG: flag,
    /**
     * Consumer dedupe rows (processed_events) are deleted after this many days. Keep it longer
     * than the producers' DEAD_LETTER_RETENTION_DAYS and OUTBOX_RETENTION_DAYS (F15).
     */
    PROCESSED_EVENTS_RETENTION_DAYS: z.coerce.number().int().min(2).max(365).default(35),
  })
  .superRefine((c, ctx) => {
    for (const issue of eventKeyIssues({
      nodeEnv: c.NODE_ENV,
      signingSecret: undefined,
      verifyKeys: c.EVENT_VERIFY_KEYS,
      requiredSources: CONSUMES_FROM,
    })) {
      ctx.addIssue({ code: 'custom', path: [issue.path], message: issue.message });
    }
    if (Object.keys(eventVerifyKeysFor(c).keys).length === 0) {
      ctx.addIssue({
        code: 'custom',
        path: ['EVENT_VERIFY_KEYS'],
        message: 'required (identity:<key>,groups:<key>)',
      });
    }
  });

/** Verify keys, with the development-only fallback to the old shared secret. */
export function eventVerifyKeysFor(
  c: Pick<NotificationsConfig, 'NODE_ENV' | 'EVENT_VERIFY_KEYS' | 'EVENT_SIGNING_SECRET'>,
) {
  return resolveEventVerifyKeys({
    nodeEnv: c.NODE_ENV,
    keys: c.EVENT_VERIFY_KEYS,
    legacySecret: c.EVENT_SIGNING_SECRET,
    sources: CONSUMES_FROM,
  });
}

export type NotificationsConfig = z.infer<typeof notificationsConfigSchema>;

export function loadNotificationsConfig(
  env: Record<string, string | undefined> = process.env,
): NotificationsConfig {
  return loadConfig(notificationsConfigSchema, env);
}
