import type { KeyObject } from 'node:crypto';
import type { FastifyInstance } from 'fastify';
import type { JWK } from 'jose';
import {
  createHttpServer,
  createLocalVerifier,
  requireAuth,
  type Logger,
  type TokenIssuer,
} from '@ft/platform';
import type { IdentityStore } from './repositories/types';
import { adminRoutes } from './routes/admin';
import { authRoutes } from './routes/auth';
import { jwksRoutes } from './routes/jwks';
import { meRoutes } from './routes/me';
import { devSmsOutboxRoutes, phoneRoutes } from './routes/phone';
import { createAccountService } from './services/account-service';
import { createAdminService } from './services/admin-service';
import { createAuthService } from './services/auth-service';
import { systemClock, type Clock } from './services/clock';
import type { LoginThrottlePolicy } from './services/login-throttle';
import type { PasswordHasher } from './services/password-hasher';
import {
  createPhoneVerificationService,
  type PhoneVerificationPolicy,
} from './services/phone-verification';
import type { DevSmsOutbox, SmsSender } from './services/sms';

export const SERVICE_NAME = 'identity';

export interface AppDeps {
  logger: Logger;
  store: IdentityStore;
  hasher: PasswordHasher;
  tokenIssuer: TokenIssuer;
  /** Identity verifies its own tokens with its own public key (no JWKS round trip). */
  publicKey: KeyObject;
  jwks: { keys: JWK[] };
  refreshTokenTtlDays: number;
  policyVersion: string;
  readinessCheck: () => Promise<boolean>;
  clock?: Clock;
  throttle?: LoginThrottlePolicy;
  /** Secret the login-throttle keys are derived from (same on every replica). */
  throttleSecret?: string;
  /** Keyed hash of the client IP for consent records; null when not configured. */
  hashIp?: (ip: string) => string | null;
  trustProxy?: boolean;
  /** SMS port for phone verification codes (F6). */
  sms: SmsSender;
  /**
   * Development/test only: the log-only adapter's outbox, served on a loopback-only route.
   * main.ts never passes it in production.
   */
  devSmsOutbox?: DevSmsOutbox;
  /** PUBLIC_DEMO=true only: verification codes returned on screen (see services/sms.ts). */
  demoCodes?: DevSmsOutbox;
  /** Secret the phone code hashes and SMS counter keys are derived from (PHONE_OTP_SECRET). */
  phoneOtpSecret?: string;
  phonePolicy?: PhoneVerificationPolicy;
}

/** Pure composition from injected dependencies; used by main.ts and by tests. */
export async function buildApp(deps: AppDeps): Promise<FastifyInstance> {
  const clock = deps.clock ?? systemClock;
  const app = await createHttpServer({
    serviceName: SERVICE_NAME,
    logger: deps.logger,
    readinessCheck: deps.readinessCheck,
    trustProxy: deps.trustProxy ?? false,
  });

  // Token-bearing and personal responses must never be cached (RFC 6749 §5.1).
  app.addHook('onSend', async (req, reply) => {
    if (
      req.url.startsWith('/auth/') ||
      req.url.startsWith('/me') ||
      req.url.startsWith('/admin/') ||
      req.url.startsWith('/dev/')
    ) {
      reply.header('cache-control', 'no-store');
    }
  });

  const auth = await createAuthService({
    store: deps.store,
    hasher: deps.hasher,
    tokens: deps.tokenIssuer,
    clock,
    refreshTokenTtlDays: deps.refreshTokenTtlDays,
    policyVersion: deps.policyVersion,
    ...(deps.throttle ? { throttle: deps.throttle } : {}),
    ...(deps.throttleSecret ? { throttleSecret: deps.throttleSecret } : {}),
  });
  const account = createAccountService({
    store: deps.store,
    auth,
    clock,
    policyVersion: deps.policyVersion,
  });
  const admin = createAdminService({ store: deps.store, clock });
  const phone = createPhoneVerificationService({
    store: deps.store,
    sms: deps.sms,
    clock,
    ...(deps.phoneOtpSecret ? { secret: deps.phoneOtpSecret } : {}),
    ...(deps.phonePolicy ? { policy: deps.phonePolicy } : {}),
    ...(deps.demoCodes ? { demoCodes: deps.demoCodes } : {}),
  });
  const authenticate = requireAuth(createLocalVerifier(deps.publicKey));

  authRoutes(app, { auth, hashIp: deps.hashIp ?? (() => null) });
  meRoutes(app, { account, authenticate, hashIp: deps.hashIp ?? (() => null) });
  phoneRoutes(app, { phone, authenticate });
  if (deps.devSmsOutbox) devSmsOutboxRoutes(app, { outbox: deps.devSmsOutbox });
  adminRoutes(app, { admin, authenticate });
  jwksRoutes(app, { jwks: deps.jwks });
  return app;
}
