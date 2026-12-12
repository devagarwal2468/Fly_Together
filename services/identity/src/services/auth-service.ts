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
import type { IdentityStore, Repositories } from '../repositories/types';
import type { Clock } from './clock';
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

export interface LockoutPolicy {
  maxAttempts: number;
  lockMs: number;
}
export const DEFAULT_LOCKOUT: LockoutPolicy = { maxAttempts: 5, lockMs: 15 * 60 * 1000 };

export class AccountLockedError extends AppError {
  constructor() {
    super(
      429,
      'RATE_LIMITED',
      'Too many failed sign-in attempts. Please try again later.',
      'ACCOUNT_LOCKED',
    );
  }
}

export interface AuthServiceDeps {
  store: IdentityStore;
  hasher: PasswordHasher;
  tokens: TokenIssuer;
  clock: Clock;
  refreshTokenTtlDays: number;
  policyVersion: string;
  lockout?: LockoutPolicy;
}

export interface AuthService {
  register(input: RegisterInput, ctx: { ipHash: string | null }): Promise<AuthResult>;
  login(input: LoginInput): Promise<AuthResult>;
  refresh(refreshToken: string): Promise<AuthResult>;
  logout(refreshToken: string): Promise<void>;
  /**
   * Checks a user's password with the same lockout rules as login. Used for re-authentication
   * (account erasure). Throws AccountLockedError or UnauthenticatedError.
   */
  verifyPassword(user: UserRow, password: string, failureMessage: string): Promise<void>;
}

export async function createAuthService(deps: AuthServiceDeps): Promise<AuthService> {
  const { store, hasher, clock } = deps;
  const lockout = deps.lockout ?? DEFAULT_LOCKOUT;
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
    const access = await deps.tokens.issue({ sub: user.id, role: user.role, name: user.name });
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

  /**
   * Lockout without check-then-act (F1): the attempt is reserved (and counted) atomically before
   * argon2 runs, so concurrent requests cannot all pass a stale lock check; and the lock is
   * checked again after a successful verify, so a lock set by attempts that finished first wins.
   */
  async function verifyPassword(user: UserRow, password: string, failureMessage: string) {
    const now = clock();
    const policy = {
      maxAttempts: lockout.maxAttempts,
      lockUntil: new Date(now.getTime() + lockout.lockMs),
    };
    const { allowed } = await store.users.reserveLoginAttempt(user.id, now, policy);
    if (!allowed) throw new AccountLockedError();
    if (await hasher.verify(user.passwordHash, password)) {
      if (!(await store.users.resetFailedLoginsIfUnlocked(user.id, clock()))) {
        throw new AccountLockedError();
      }
      return;
    }
    const { lockedUntil } = await store.users.recordFailedLogin(user.id, clock(), policy);
    if (lockedUntil) throw new AccountLockedError();
    throw new UnauthenticatedError(failureMessage);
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

    async login(input) {
      const user = await store.users.findByEmail(input.email);
      if (!user || user.erasedAt) {
        await hasher.verify(dummyHash, input.password);
        throw new UnauthenticatedError(INVALID_CREDENTIALS);
      }
      await verifyPassword(user, input.password, INVALID_CREDENTIALS);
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
