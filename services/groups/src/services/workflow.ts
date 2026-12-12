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
