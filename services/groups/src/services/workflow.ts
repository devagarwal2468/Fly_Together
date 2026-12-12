import { statusAfterHeadcountChange, type GroupStatus } from '@ft/domain';
import type { GroupRow, MemberRow } from '../db/schema';
import type { Repositories } from '../repositories/types';
import { routeCode } from './mappers';
import type { PaymentProvider } from './payment';

/** Active member ids plus extra users (e.g. someone who just left), de-duplicated, in order. */
export async function recipients(
  r: Repositories,
  groupId: string,
  ...extra: string[]
): Promise<string[]> {
  return [...new Set([...(await r.members.activeUserIds(groupId)), ...extra])];
}

/**
 * Moves the group to `to` and writes history in the caller's transaction. Unless `silent`, also
 * writes a group.status_changed event. The first arrival at MIN_REACHED is stamped in
 * min_reached_at.
 */
export async function changeStatus(
  r: Repositories,
  grp: GroupRow,
  to: GroupStatus,
  o: {
    note: string | null;
    changedBy: string | null;
    now: Date;
    recipientUserIds: string[];
    silent?: boolean;
  },
): Promise<GroupRow> {
  const firstMinimum = to === 'MIN_REACHED' && grp.minReachedAt == null;
  const updated = await r.groups.update(
    grp.id,
    firstMinimum ? { status: to, minReachedAt: o.now } : { status: to },
    o.now,
  );
  await r.history.insert({
    groupId: grp.id,
    fromStatus: grp.status,
    toStatus: to,
    note: o.note,
    changedBy: o.changedBy,
    changedAt: o.now,
  });
  if (o.silent) return updated;
  await r.events.publish('group.status_changed', {
    groupId: grp.id,
    route: routeCode(grp),
    recipientUserIds: o.recipientUserIds,
    from: grp.status,
    to,
    note: o.note,
  });
  return updated;
}

/**
 * Applies the automatic GATHERING ⇄ MIN_REACHED rule after seats changed. Only the group's first
 * arrival at MIN_REACHED is announced to members; later automatic flips are recorded in history
 * but emit no event, so join/leave loops cannot spam everyone (security review F7).
 */
export async function applyHeadcountRule(
  r: Repositories,
  grp: GroupRow,
  o: { changedBy: string | null; now: Date; extraRecipients?: string[] },
): Promise<GroupRow> {
  const next = statusAfterHeadcountChange(
    grp.status as GroupStatus,
    grp.seatsTaken,
    grp.minGroupSize,
  );
  if (next === grp.status) return grp;
  const note =
    next === 'MIN_REACHED'
      ? 'Automatic: minimum group size reached'
      : 'Automatic: below the minimum group size again';
  const announce = next === 'MIN_REACHED' && grp.minReachedAt == null;
  return changeStatus(r, grp, next, {
    note,
    changedBy: o.changedBy,
    now: o.now,
    recipientUserIds: announce ? await recipients(r, grp.id, ...(o.extraRecipients ?? [])) : [],
    silent: !announce,
  });
}

/**
 * The one seat-accounting path for a member who stops being ACTIVE (leave and erasure): marks
 * the membership LEFT, releases its seats, cancels its CONFIRMED requests (BOOKED ones stay),
 * releases their simulated commitments and applies the automatic status rule. Call with the group
 * row locked (FOR UPDATE). Returns undefined when the membership was no longer ACTIVE.
 *
 * `announce: false` (erasure) writes no group.member_left and never names the user as a recipient.
 */
export async function releaseMembership(
  r: Repositories,
  payments: PaymentProvider,
  member: MemberRow,
  o: { now: Date; announce: boolean },
): Promise<GroupRow | undefined> {
  const left = await r.members.markLeft(member.id, o.now);
  if (!left) return undefined;
  let grp = await r.groups.releaseSeats(left.groupId, left.seats, 1, o.now);
  for (const bk of await r.bookings.cancelConfirmedForMember(left.id, o.now)) {
    if (bk.paymentReference) await payments.releaseCommitment(bk.paymentReference);
  }
  if (o.announce) {
    await r.events.publish('group.member_left', {
      groupId: grp.id,
      route: routeCode(grp),
      recipientUserIds: await recipients(r, grp.id, left.userId),
      userId: left.userId,
      seats: left.seats,
      seatsTaken: grp.seatsTaken,
      targetSize: grp.targetSize,
    });
  }
  grp = await applyHeadcountRule(r, grp, {
    changedBy: null,
    now: o.now,
    extraRecipients: o.announce ? [left.userId] : [],
  });
  return grp;
}
