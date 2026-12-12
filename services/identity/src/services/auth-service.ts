import { randomBytes, randomUUID } from 'node:crypto';
import type { AuthResult, ConsentPurpose, LoginInput, RegisterInput } from '@ft/contracts';
import {
  AppError,
  ConflictError,
  UnauthenticatedError,
  ValidationError,
  type TokenIssuer,
} from '@ft/platform';
import type { UserRow } from '../db/schema';
import type { IdentityStore, Repositories, ThrottleRuleAt } from '../repositories/types';
import type { Clock } from './clock';
import {
  createThrottleKeys,
  DEFAULT_LOGIN_THROTTLE,
  type LoginThrottlePolicy,
  type ThrottleRule,
} from './login-throttle';
import { toUserDto } from './dto';
import type { PasswordHasher } from './password-hasher';
import { checkPasswordPolicy } from './password-policy';
import { generateRefreshToken, hashRefreshToken } from './refresh-token';

export const INVALID_CREDENTIALS = 'Invalid email or password';
const DAY_MS = 24 * 60 * 60 * 1000;

/** Consents recorded at registration (DPDP Act 2023): the account itself and data sharing. */
export const REGISTRATION_CONSENTS: readonly ConsentPurpose[] = [
  'account',
  'group-booking-data-sharing',
];

/**
 * Returned when a throttle refuses a sign-in attempt. The same status, body and argon2 cost for
 * registered and unknown emails (F3): 429 is chosen over 401 because both are throttled
 * identically, so it reveals nothing, and it tells a real user to wait rather than suggesting
 * that their correct password is wrong.
 */
export class LoginThrottledError extends AppError {
  constructor() {
    super(
      429,
      'RATE_LIMITED',
      'Too many failed sign-in attempts. Please try again later.',
      'TOO_MANY_ATTEMPTS',
    );
  }
}

/** Where a sign-in attempt comes from (req.ip: the gateway's x-forwarded-for when TRUST_PROXY). */
export interface ClientContext {
  clientIp: string;
}
/** Without a client IP every caller shares one bucket per email (the strict per-account lock). */
const NO_CLIENT: ClientContext = { clientIp: '' };

export interface AuthServiceDeps {
  store: IdentityStore;
  hasher: PasswordHasher;
  tokens: TokenIssuer;
  clock: Clock;
  refreshTokenTtlDays: number;
  policyVersion: string;
  throttle?: LoginThrottlePolicy;
  /** Secret the throttle keys are derived from; shared by all replicas. Random when omitted. */
  throttleSecret?: string;
}

export interface AuthService {
  register(input: RegisterInput, ctx: { ipHash: string | null }): Promise<AuthResult>;
  login(input: LoginInput, ctx?: ClientContext): Promise<AuthResult>;
  refresh(refreshToken: string): Promise<AuthResult>;
  logout(refreshToken: string): Promise<void>;
  /**
   * Checks a user's password with the same throttling as login. Used for re-authentication
   * (account erasure). Throws LoginThrottledError or UnauthenticatedError.
   */
  verifyPassword(
    user: UserRow,
    password: string,
    failureMessage: string,
    ctx?: ClientContext,
  ): Promise<void>;
}

export async function createAuthService(deps: AuthServiceDeps): Promise<AuthService> {
  const { store, hasher, clock } = deps;
  const throttle = deps.throttle ?? DEFAULT_LOGIN_THROTTLE;
  const throttleKeys = createThrottleKeys(deps.throttleSecret);
  // A real hash with real parameters, so unknown emails cost the same verify as known ones.
  const dummyHash = await hasher.hash(randomBytes(32).toString('base64url'));

  async function startSession(
    repos: Repositories,
    user: UserRow,
    familyId: string = randomUUID(),
  ): Promise<{ result: AuthResult; tokenId: string }> {
    const now = clock();
    const refreshToken = generateRefreshToken();
    const tokenId = randomUUID();
    const refreshTokenExpiresAt = new Date(now.getTime() + deps.refreshTokenTtlDays * DAY_MS);
    await repos.refreshTokens.insert({
      id: tokenId,
      userId: user.id,
      tokenHash: hashRefreshToken(refreshToken),
      familyId,
      expiresAt: refreshTokenExpiresAt,
      createdAt: now,
    });
    const access = await deps.tokens.issue({
      sub: user.id,
      role: user.role,
      name: user.name,
      // F6: groups refuses create/join without it. Read from the row at every issue and refresh,
      // so it turns true at the first refresh after verification.
      pv: user.phoneVerifiedAt !== null,
    });
    return {
      tokenId,
      result: {
        user: toUserDto(user),
        accessToken: access.token,
        accessTokenExpiresAt: access.expiresAt.toISOString(),
        refreshToken,
        refreshTokenExpiresAt: refreshTokenExpiresAt.toISOString(),
      },
    };
  }

  const ruleAt = (rule: ThrottleRule, now: Date): ThrottleRuleAt => ({
    maxAttempts: rule.maxAttempts,
    windowStart: new Date(now.getTime() - rule.windowMs),
    lockUntil: new Date(now.getTime() + rule.lockMs),
  });

  /**
   * One throttled password check for an email, whether or not it has an account.
   * - F1: the attempt is reserved (and counted) atomically before argon2 runs, so concurrent
   *   requests cannot all pass a stale check; after a successful verify the locks are checked
   *   again, so a lock set by attempts that finished first wins and no token is issued.
   * - F3: counters are keyed by HMAC(email) and HMAC(email, client IP), never by user id, so an
   *   unknown email behaves exactly like a registered one; every refusal costs one argon2 verify.
   */
  async function checkPassword(
    email: string,
    passwordHash: string | undefined,
    password: string,
    failureMessage: string,
    ctx: ClientContext,
  ): Promise<void> {
    const keys = throttleKeys(email, ctx.clientIp);
    const now = clock();
    const perClient = ruleAt(throttle.perClient, now);
    const perEmail = ruleAt(throttle.perEmail, now);
    const reserved =
      (await store.loginThrottle.reserve(keys.perClient, now, perClient)) &&
      (await store.loginThrottle.reserve(keys.perEmail, now, perEmail));
    if (!reserved) {
      await hasher.verify(dummyHash, password);
      throw new LoginThrottledError();
    }
    const ok = await hasher.verify(passwordHash ?? dummyHash, password);
    if (ok && passwordHash !== undefined) {
      const after = clock();
      const stillAllowed = await store.transaction(
        async (repos) =>
          !(await repos.loginThrottle.isLocked(keys.perEmail, after)) &&
          (await repos.loginThrottle.resetIfUnlocked(keys.perClient, after)),
      );
      if (!stillAllowed) throw new LoginThrottledError();
      return;
    }
    const after = clock();
    const lockedClient = await store.loginThrottle.recordFailure(keys.perClient, after, perClient);
    const lockedEmail = await store.loginThrottle.recordFailure(keys.perEmail, after, perEmail);
    if (lockedClient || lockedEmail) throw new LoginThrottledError();
    throw new UnauthenticatedError(failureMessage);
  }

  async function verifyPassword(
    user: UserRow,
    password: string,
    failureMessage: string,
    ctx: ClientContext = NO_CLIENT,
  ) {
    await checkPassword(user.email, user.passwordHash, password, failureMessage, ctx);
  }

  return {
    verifyPassword,

    async register(input, ctx) {
      const issues = checkPasswordPolicy(input.password, { email: input.email });
      if (issues.length > 0) throw new ValidationError('Some fields are invalid', issues);
      const passwordHash = await hasher.hash(input.password);
      return store.transaction(async (repos) => {
        const now = clock();
        const user = await repos.users.insertIfEmailFree({
          email: input.email,
          name: input.name,
          phone: input.phone ?? null,
          passwordHash,
          role: 'USER',
          createdAt: now,
        });
        if (!user) {
          throw new ConflictError('EMAIL_TAKEN', 'An account with this email already exists');
        }
        for (const purpose of REGISTRATION_CONSENTS) {
          await repos.consents.insert({
            userId: user.id,
            purpose,
            policyVersion: deps.policyVersion,
            grantedAt: now,
            ipHash: ctx.ipHash,
          });
        }
        await repos.events.publish('user.registered', {
          userId: user.id,
          name: user.name,
          recipientUserIds: [user.id],
        });
        return (await startSession(repos, user)).result;
      });
    },

    async login(input, ctx = NO_CLIENT) {
      const found = await store.users.findByEmail(input.email);
      const user = found && !found.erasedAt ? found : undefined;
      // Unknown and erased emails go through the same throttle and a dummy-hash verify.
      await checkPassword(
        input.email,
        user?.passwordHash,
        input.password,
        INVALID_CREDENTIALS,
        ctx,
      );
      // checkPassword only returns for a real account; this guard is for the type checker.
      if (!user) throw new UnauthenticatedError(INVALID_CREDENTIALS);
      return store.transaction(async (repos) => (await startSession(repos, user)).result);
    },

    async refresh(refreshToken) {
      const now = clock();
      const outcome = await store.transaction(async (repos) => {
        const row = await repos.refreshTokens.findByHash(hashRefreshToken(refreshToken));
        if (!row) return { kind: 'invalid' as const };
        if (row.revokedAt) {
          await repos.refreshTokens.revokeFamily(row.familyId, now);
          return { kind: 'reuse' as const };
        }
        if (row.expiresAt <= now) return { kind: 'invalid' as const };
        const user = await repos.users.findById(row.userId);
        if (!user || user.erasedAt) return { kind: 'invalid' as const };
        // Conditional revoke: of two concurrent uses only one can win; the loser is reuse.
        if (!(await repos.refreshTokens.revokeIfActive(row.id, now))) {
          await repos.refreshTokens.revokeFamily(row.familyId, now);
          return { kind: 'reuse' as const };
        }
        const next = await startSession(repos, user, row.familyId);
        await repos.refreshTokens.setReplacedBy(row.id, next.tokenId);
        return { kind: 'ok' as const, result: next.result };
      });
      // Thrown outside the transaction so the family revocation above is committed.
      if (outcome.kind !== 'ok') {
        throw new UnauthenticatedError('Your session has expired, please sign in again');
      }
      return outcome.result;
    },

    async logout(refreshToken) {
      await store.refreshTokens.revokeByHash(hashRefreshToken(refreshToken), clock());
    },
  };
}
