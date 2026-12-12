import type { ConsentDto, ConsentPurpose, UpdateProfileInput, UserDto } from '@ft/contracts';
import { isKnownCityCode } from '@ft/domain';
import {
  BusinessRuleError,
  ConflictError,
  NotFoundError,
  UnauthenticatedError,
  ValidationError,
} from '@ft/platform';
import type { UserRow } from '../db/schema';
import type { IdentityStore, ProfilePatch } from '../repositories/types';
import type { AuthService, ClientContext } from './auth-service';
import type { Clock } from './clock';
import { toConsentDto, toUserDto } from './dto';

export interface AccountService {
  getProfile(userId: string): Promise<UserDto>;
  updateProfile(userId: string, input: UpdateProfileInput): Promise<UserDto>;
  listConsents(userId: string): Promise<ConsentDto[]>;
  withdrawConsent(userId: string, purpose: ConsentPurpose): Promise<ConsentDto>;
  /**
   * DPDP erasure: re-authenticate, anonymise (including the verified phone), revoke sessions,
   * delete any pending phone code, withdraw consents, scrub the name from old outbox events,
   * emit user.erased.
   */
  erase(userId: string, password: string, ctx?: ClientContext): Promise<void>;
}

/**
 * Everything here acts on the caller's own account: the user id always comes from the verified
 * access token (never from the request), which is what prevents BOLA.
 */
export function createAccountService(deps: {
  store: IdentityStore;
  auth: Pick<AuthService, 'verifyPassword'>;
  clock: Clock;
}): AccountService {
  const { store, clock } = deps;

  async function activeUser(userId: string): Promise<UserRow> {
    const user = await store.users.findById(userId);
    if (!user || user.erasedAt) throw new UnauthenticatedError();
    return user;
  }

  return {
    async getProfile(userId) {
      return toUserDto(await activeUser(userId));
    },

    async updateProfile(userId, input) {
      const patch: ProfilePatch = {};
      if (input.name !== undefined) patch.name = input.name;
      if (input.phone !== undefined) {
        const current = await activeUser(userId);
        if (current.phoneVerifiedAt && input.phone !== current.phone) {
          // A verified number changes only through a new verification (F6). Removing it is allowed
          // (the person's choice), and removes the verification with it.
          if (input.phone !== null) {
            throw new ConflictError(
              'PHONE_VERIFIED',
              'Your mobile number is verified. To change it, verify the new number.',
            );
          }
          patch.phoneVerifiedAt = null;
        }
        patch.phone = input.phone;
      }
      if (input.homeCityCode !== undefined) {
        const code = input.homeCityCode === null ? null : input.homeCityCode.toUpperCase();
        if (code !== null && !isKnownCityCode(code)) {
          throw new ValidationError('Some fields are invalid', [
            { path: 'homeCityCode', message: 'Unknown city code' },
          ]);
        }
        patch.homeCityCode = code;
      }
      const updated = await store.users.updateProfile(userId, patch, clock());
      if (!updated) throw new UnauthenticatedError();
      return toUserDto(updated);
    },

    async listConsents(userId) {
      await activeUser(userId);
      return (await store.consents.listForUser(userId)).map(toConsentDto);
    },

    async withdrawConsent(userId, purpose) {
      if (purpose === 'account') {
        throw new BusinessRuleError(
          'USE_ACCOUNT_DELETION',
          'Account consent cannot be withdrawn on its own. Delete your account instead.',
        );
      }
      await activeUser(userId);
      const [withdrawn] = await store.consents.withdrawActive(userId, purpose, clock());
      if (withdrawn) return toConsentDto(withdrawn);
      // Idempotent: return the most recent existing withdrawal for this purpose.
      const latest = (await store.consents.listForUser(userId))
        .filter((c) => c.purpose === purpose)
        .at(-1);
      if (!latest) throw new NotFoundError('No consent recorded for this purpose');
      return toConsentDto(latest);
    },

    async erase(userId, password, ctx) {
      const user = await activeUser(userId);
      await deps.auth.verifyPassword(user, password, 'Incorrect password', ctx);
      await store.transaction(async (repos) => {
        const now = clock();
        await repos.users.anonymise(userId, now);
        await repos.refreshTokens.revokeAllForUser(userId, now);
        // anonymise() clears phone and phone_verified_at; the pending code also holds the number.
        await repos.phoneVerifications.deleteForUser(userId);
        await repos.consents.withdrawAllForUser(userId, now);
        // The name in user.registered must not outlive the account (DPDP erasure).
        await repos.outbox.scrubUser(userId);
        await repos.events.publish('user.erased', { userId, recipientUserIds: [] });
      });
    },
  };
}
