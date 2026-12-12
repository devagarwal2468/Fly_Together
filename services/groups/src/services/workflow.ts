import { statusAfterHeadcountChange, type GroupStatus } from '@ft/domain';
import type { GroupRow } from '../db/schema';
import type { Repositories } from '../repositories/types';
import { routeCode } from './mappers';

/** Active member ids plus extra users (e.g. someone who just left), de-duplicated, in order. */
export async function recipients(
  r: Repositories,
  groupId: string,
  ...extra: string[]
): Promise<string[]> {
  return [...new Set([...(await r.members.activeUserIds(groupId)), ...extra])];
}

/** Moves the group to `to`, writes history and a group.status_changed event in the caller's transaction. */
export async function changeStatus(
  r: Repositories,
  grp: GroupRow,
  to: GroupStatus,
  o: { note: string | null; changedBy: string | null; now: Date; recipientUserIds: string[] },
): Promise<GroupRow> {
  const updated = await r.groups.update(grp.id, { status: to }, o.now);
  await r.history.insert({
    groupId: grp.id,
    fromStatus: grp.status,
    toStatus: to,
    note: o.note,
    changedBy: o.changedBy,
    changedAt: o.now,
  });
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

/** Applies the automatic GATHERING ⇄ MIN_REACHED rule after seats changed. */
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
  return changeStatus(r, grp, next, {
    note,
    changedBy: o.changedBy,
    now: o.now,
    recipientUserIds: await recipients(r, grp.id, ...(o.extraRecipients ?? [])),
  });
}
