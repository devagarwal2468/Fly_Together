import { PHONE_VERIFICATION_REQUIRED } from '@ft/contracts';
import { AppError, BusinessRuleError } from '@ft/platform';
import { seatCapForMember } from '@ft/domain';
import type { GroupRules } from '../config';
import type { Repositories } from '../repositories/types';
import type { Actor } from './context';

/**
 * F6: a throwaway account cannot hold seats. Creating or joining needs a verified mobile number
 * (identity's `pv` claim; one verified number per active account). 403, not 422: the request is
 * fine, the caller is not yet allowed to make it. Leaving, reading and quote responses are not
 * gated, so existing members are never locked out of their groups.
 */
export function assertPhoneVerified(actor: Actor, rules: GroupRules): void {
  if (rules.requirePhoneVerification && !actor.phoneVerified) {
    throw new AppError(
      403,
      'FORBIDDEN',
      'Please verify your mobile number before you create or join a group.',
      PHONE_VERIFICATION_REQUIRED,
    );
  }
}

/**
 * Anti-squatting limits (security review F6). They apply to creators and joiners alike.
 * Not a substitute for phone/OTP verification and a refundable deposit (see the README).
 */
export function assertSeatsAllowed(seats: number, targetSize: number, rules: GroupRules): void {
  const cap = seatCapForMember({
    targetSize,
    maxSeatsPerMember: rules.maxSeatsPerMember,
    maxMemberShareBps: rules.maxMemberShareBps,
  });
  if (seats > cap) {
    throw new BusinessRuleError(
      'TOO_MANY_SEATS',
      `One traveller can hold at most ${cap} seats in this group`,
    );
  }
}

/** Call inside the transaction after lockActor, so concurrent joins cannot pass the cap. */
export async function assertCanTakeAnotherGroup(
  r: Repositories,
  userId: string,
  rules: GroupRules,
): Promise<void> {
  if ((await r.members.countOpenGroupsForUser(userId)) >= rules.maxActiveGroupsPerUser) {
    throw new BusinessRuleError(
      'TOO_MANY_ACTIVE_GROUPS',
      `You can be in at most ${rules.maxActiveGroupsPerUser} open groups at a time`,
    );
  }
}
