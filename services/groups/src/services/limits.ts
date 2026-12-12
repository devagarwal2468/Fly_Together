import { BusinessRuleError } from '@ft/platform';
import { seatCapForMember } from '@ft/domain';
import type { GroupRules } from '../config';
import type { Repositories } from '../repositories/types';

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

/** Call inside the transaction; takes the per-user lock so concurrent joins cannot pass the cap. */
export async function assertCanTakeAnotherGroup(
  r: Repositories,
  userId: string,
  rules: GroupRules,
): Promise<void> {
  await r.members.lockUser(userId);
  if ((await r.members.countOpenGroupsForUser(userId)) >= rules.maxActiveGroupsPerUser) {
    throw new BusinessRuleError(
      'TOO_MANY_ACTIVE_GROUPS',
      `You can be in at most ${rules.maxActiveGroupsPerUser} open groups at a time`,
    );
  }
}
