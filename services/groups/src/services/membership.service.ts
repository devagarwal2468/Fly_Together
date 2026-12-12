import { BusinessRuleError, ConflictError, NotFoundError } from '@ft/platform';
import {
  checkJoinEligibility,
  checkLeaveEligibility,
  type GroupStatus,
  type JoinRefusal,
  type LeaveRefusal,
} from '@ft/domain';
import type { GroupDto, JoinGroupInput } from '@ft/contracts';
import { isUniqueViolation } from '../db/pg-errors';
import type { GroupRow } from '../db/schema';
import type { Repositories } from '../repositories/types';
import type { Actor, ServiceContext } from './context';
import { routeCode, toGroupDto } from './mappers';
import { assertCanTakeAnotherGroup, assertPhoneVerified, assertSeatsAllowed } from './limits';
import { lockActor } from './actor-lock';
import { applyHeadcountRule, recipients, releaseMembership } from './workflow';

const JOIN_MESSAGES: Record<JoinRefusal, string> = {
  ALREADY_MEMBER: 'You are already a member of this group',
  GROUP_FULL: 'This group does not have enough free seats',
  DEADLINE_PASSED: 'The booking deadline for this group has passed',
  GROUP_CLOSED: 'This group is no longer accepting travellers',
  INVALID_SEATS: 'Choose between 1 and 9 seats',
};

const LEAVE_MESSAGES: Record<LeaveRefusal, string> = {
  NOT_A_MEMBER: 'You are not a member of this group',
  BOOKING_LOCKED: 'The booking is confirmed; seats can no longer be released here',
  GROUP_CLOSED: 'This group was cancelled; there is nothing to leave',
};

function joinRefusal(reason: JoinRefusal): Error {
  return reason === 'ALREADY_MEMBER'
    ? new ConflictError(reason, JOIN_MESSAGES[reason])
    : new BusinessRuleError(reason, JOIN_MESSAGES[reason]);
}

const eligibilityView = (grp: GroupRow) => ({
  status: grp.status as GroupStatus,
  seatsTaken: grp.seatsTaken,
  targetSize: grp.targetSize,
  bookingDeadline: grp.bookingDeadline,
});

export class MembershipService {
  constructor(private readonly ctx: ServiceContext) {}

  async join(groupId: string, input: JoinGroupInput, actor: Actor): Promise<GroupDto> {
    assertPhoneVerified(actor, this.ctx.rules);
    const now = this.ctx.clock();
    return this.ctx.uow.transaction(async (r) => {
      // Lock order: user (advisory), then group. Refuses an erased user inside the transaction.
      await lockActor(r, actor.userId);
      const current = await r.groups.findById(groupId);
      if (!current) throw new NotFoundError('Group not found');
      const existing = await r.members.findActive(groupId, actor.userId);
      const verdict = checkJoinEligibility({
        group: eligibilityView(current),
        seats: input.seats,
        alreadyMember: existing !== undefined,
        now,
      });
      if (!verdict.ok) throw joinRefusal(verdict.reason);
      await this.assertCooldownOver(r, groupId, actor.userId, now);
      assertSeatsAllowed(input.seats, current.targetSize, this.ctx.rules);
      // The group row is locked later by takeSeats.
      await assertCanTakeAnotherGroup(r, actor.userId, this.ctx.rules);

      // Capacity guard: one conditional UPDATE, so concurrent joins can never overbook.
      let grp = await r.groups.takeSeats(groupId, input.seats, now);
      if (!grp) {
        const latest = (await r.groups.findById(groupId)) ?? current;
        const again = checkJoinEligibility({
          group: eligibilityView(latest),
          seats: input.seats,
          alreadyMember: false,
          now,
        });
        throw joinRefusal(again.ok ? 'GROUP_FULL' : again.reason);
      }

      let member;
      try {
        member = await r.members.insert({
          groupId,
          userId: actor.userId,
          displayName: actor.name,
          seats: input.seats,
          shareNameWithGroup: input.shareNameWithGroup,
          contactPhone: input.contactPhone ?? null,
          maxAcceptableFare: null,
          joinedAt: now,
        });
      } catch (err) {
        // A concurrent duplicate join from the same user lost the race; the transaction rolls back.
        if (isUniqueViolation(err, 'group_members_active_uq')) throw joinRefusal('ALREADY_MEMBER');
        throw err;
      }

      await r.events.publish('group.member_joined', {
        groupId,
        route: routeCode(grp),
        recipientUserIds: await recipients(r, groupId),
        userId: actor.userId,
        seats: input.seats,
        seatsTaken: grp.seatsTaken,
        targetSize: grp.targetSize,
      });
      grp = await applyHeadcountRule(r, grp, { changedBy: null, now });
      return toGroupDto(grp, this.ctx.rules, {
        membership: member,
        activeQuote: (await r.quotes.findActive(groupId)) ?? null,
      });
    });
  }

  /** Anti-flapping (F7): no rejoining the same group for REJOIN_COOLDOWN_HOURS after leaving. */
  private async assertCooldownOver(
    r: Repositories,
    groupId: string,
    userId: string,
    now: Date,
  ): Promise<void> {
    const hours = this.ctx.rules.rejoinCooldownHours;
    if (hours <= 0) return;
    const leftAt = await r.members.lastLeftAt(groupId, userId);
    if (leftAt && now.getTime() - leftAt.getTime() < hours * 3_600_000) {
      throw new BusinessRuleError(
        'REJOIN_COOLDOWN',
        `You left this group recently; you can join it again ${hours} hours after leaving`,
      );
    }
  }

  async leave(groupId: string, actor: Actor): Promise<GroupDto> {
    const now = this.ctx.clock();
    return this.ctx.uow.transaction(async (r) => {
      const locked = await r.groups.findByIdForUpdate(groupId);
      if (!locked) throw new NotFoundError('Group not found');
      const member = await r.members.findActive(groupId, actor.userId);
      const verdict = checkLeaveEligibility({
        status: locked.status as GroupStatus,
        isMember: member !== undefined,
        hasBookedRequest: member ? await r.bookings.hasBookedForMember(member.id) : false,
      });
      if (!verdict.ok) throw new BusinessRuleError(verdict.reason, LEAVE_MESSAGES[verdict.reason]);
      const grp = await releaseMembership(r, this.ctx.payments, member!, { now, announce: true });
      if (!grp) throw new BusinessRuleError('NOT_A_MEMBER', LEAVE_MESSAGES.NOT_A_MEMBER);
      return toGroupDto(grp, this.ctx.rules, {
        membership: null,
        activeQuote: (await r.quotes.findActive(groupId)) ?? null,
      });
    });
  }
}
