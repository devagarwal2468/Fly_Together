import { createPrivateKey, createPublicKey, type KeyObject } from 'node:crypto';
import { z } from 'zod';
import {
  baseConfigSchema,
  csv,
  eventKeyIssues,
  eventSigningKeyEnv,
  isPlaceholderSecret,
  loadConfig,
  secret,
} from '@ft/platform';
import { Email, Password } from '@ft/contracts';

/** Development-only default so `npm run dev` works without setup. Refused in production. */
export const DEV_IDENTITY_HASH_SECRET = 'dev-only-identity-hash-secret-do-not-use-in-prod';
/** Development-only key for phone verification code hashes (F6). Refused in production. */
export const DEV_PHONE_OTP_SECRET = 'dev-only-phone-otp-secret-do-not-use-in-production';

/**
 * Values published in the repository (`.env.example`, current and earlier versions). Anyone can
 * read them, so production refuses them, as well as anything starting with "change-me".
 */
export const PUBLIC_PLACEHOLDERS: ReadonlySet<string> = new Set([
  DEV_IDENTITY_HASH_SECRET,
  DEV_PHONE_OTP_SECRET,
  'dev-only-event-signing-secret-do-not-use-in-prod',
  'change-me-to-a-long-random-string-of-48-chars',
  'change-me-admin-password',
  'change-me-before-first-start',
]);

function isPublicPlaceholder(value: string | undefined): boolean {
  return value !== undefined && (PUBLIC_PLACEHOLDERS.has(value) || isPlaceholderSecret(value));
}

function isEd25519Pkcs8(pem: string): boolean {
  try {
    if (!pem.includes('BEGIN PRIVATE KEY')) return false;
    return createPrivateKey({ key: pem, format: 'pem' }).asymmetricKeyType === 'ed25519';
  } catch {
    return false;
  }
}

/** True when the access-token key and the event key are the same key pair. */
function sameKeyPair(jwtPem: string | undefined, eventKey: KeyObject | undefined): boolean {
  if (!jwtPem || !eventKey || !isEd25519Pkcs8(jwtPem)) return false;
  return createPublicKey(createPrivateKey(jwtPem)).equals(createPublicKey(eventKey));
}

export const identityConfigSchema = baseConfigSchema
  .extend({
    SERVICE_NAME: z.string().min(1).default('identity'),
    PORT: z.coerce.number().int().min(0).max(65535).default(4001),
    /** PKCS8 PEM Ed25519 key. Required in production; generated and persisted in development. */
    JWT_PRIVATE_KEY: z
      .string()
      .optional()
      .transform((v) => (v ? v.replace(/\\n/g, '\n').trim() + '\n' : undefined)),
    ACCESS_TOKEN_TTL_SECONDS: z.coerce.number().int().min(60).max(3600).default(900),
    REFRESH_TOKEN_TTL_DAYS: z.coerce.number().int().min(1).max(365).default(30),
    EVENT_SUBSCRIBERS: csv.pipe(z.array(z.url())),
    /**
     * identity's Ed25519 private key for events (PKCS8, base64 DER or PEM; F9). Consumers hold only
     * its public half (EVENT_VERIFY_KEYS=identity:<public key>). Required in production and
     * whenever EVENT_SUBSCRIBERS is set.
     */
    EVENT_SIGNING_KEY: eventSigningKeyEnv,
    /**
     * Root of the consent IP-hash and login-throttle HMAC keys (HKDF, one label each). Never
     * leaves identity: unlike the event key, no other service needs anything derived from it.
     */
    IDENTITY_HASH_SECRET: secret(32).default(DEV_IDENTITY_HASH_SECRET),
    ADMIN_EMAIL: Email.optional(),
    ADMIN_PASSWORD: Password.optional(),
    /** HMAC key (via HKDF) for phone verification code hashes and SMS counter keys (F6). */
    PHONE_OTP_SECRET: secret(32).default(DEV_PHONE_OTP_SECRET),
    /**
     * Daily cap on verification SMS per client IP (F6, SMS pumping). Shared IPs (carrier CGNAT,
     * campus NAT) need headroom; local dev raises it because seed and E2E all come from 127.0.0.1.
     */
    PHONE_OTP_MAX_SENDS_PER_IP_PER_DAY: z.coerce.number().int().min(1).max(100_000).default(30),
    /** Version of the terms/privacy notice recorded with each consent. */
    POLICY_VERSION: z.string().min(1).max(40).default('2026-12-12'),
    /** Published outbox events are deleted after this many days (their payloads hold names). */
    OUTBOX_RETENTION_DAYS: z.coerce.number().int().min(1).max(365).default(7),
    /** Dead-lettered outbox events are kept this long as evidence, then deleted (logged first). */
    DEAD_LETTER_RETENTION_DAYS: z.coerce.number().int().min(1).max(365).default(30),
    /**
     * A public demo site with no SMS provider: verification codes are shown to the signed-in
     * person instead of sent. Must never be set on a deployment real customers use.
     */
    PUBLIC_DEMO: z
      .enum(['true', 'false'])
      .default('false')
      .transform((v) => v === 'true'),
    /** Trust X-Forwarded-For (only when behind the gateway/load balancer). */
    TRUST_PROXY: z
      .enum(['true', 'false'])
      .default('false')
      .transform((v) => v === 'true'),
  })
  .superRefine((c, ctx) => {
    for (const issue of eventKeyIssues({
      nodeEnv: c.NODE_ENV,
      signing: { key: c.EVENT_SIGNING_KEY, delivers: c.EVENT_SUBSCRIBERS.length > 0 },
      verifyKeys: {},
      requiredSources: [],
    })) {
      ctx.addIssue({ code: 'custom', path: [issue.path], message: issue.message });
    }
    if (c.JWT_PRIVATE_KEY !== undefined && !isEd25519Pkcs8(c.JWT_PRIVATE_KEY)) {
      ctx.addIssue({
        code: 'custom',
        path: ['JWT_PRIVATE_KEY'],
        message: 'must be an Ed25519 private key in PKCS8 PEM format',
      });
    }
    if (c.NODE_ENV === 'production') {
      if (!c.JWT_PRIVATE_KEY) {
        ctx.addIssue({
          code: 'custom',
          path: ['JWT_PRIVATE_KEY'],
          message: 'required in production',
        });
      }
      if (isPublicPlaceholder(c.IDENTITY_HASH_SECRET)) {
        ctx.addIssue({
          code: 'custom',
          path: ['IDENTITY_HASH_SECRET'],
          message:
            'required in production (the development default and the .env.example value are not allowed)',
        });
      }
      if (isPublicPlaceholder(c.PHONE_OTP_SECRET)) {
        ctx.addIssue({
          code: 'custom',
          path: ['PHONE_OTP_SECRET'],
          message:
            'required in production (the development default and the .env.example value are not allowed)',
        });
      }
      if (sameKeyPair(c.JWT_PRIVATE_KEY, c.EVENT_SIGNING_KEY)) {
        ctx.addIssue({
          code: 'custom',
          path: ['EVENT_SIGNING_KEY'],
          message: 'must differ from JWT_PRIVATE_KEY (one key per purpose)',
        });
      }
      if (isPublicPlaceholder(c.ADMIN_PASSWORD)) {
        ctx.addIssue({
          code: 'custom',
          path: ['ADMIN_PASSWORD'],
          message: 'the .env.example placeholder is not allowed in production',
        });
      }
    }
    if (c.ADMIN_EMAIL && !c.ADMIN_PASSWORD) {
      ctx.addIssue({
        code: 'custom',
        path: ['ADMIN_PASSWORD'],
        message: 'required with ADMIN_EMAIL',
      });
    }
    if (c.ADMIN_PASSWORD && !c.ADMIN_EMAIL) {
      ctx.addIssue({
        code: 'custom',
        path: ['ADMIN_EMAIL'],
        message: 'required with ADMIN_PASSWORD',
      });
    }
  });

export type IdentityConfig = z.infer<typeof identityConfigSchema>;

export function loadIdentityConfig(
  env: Record<string, string | undefined> = process.env,
): IdentityConfig {
  return loadConfig(identityConfigSchema, env);
}
