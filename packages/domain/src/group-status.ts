export const STATUS_ORDER = [
  'GATHERING',
  'MIN_REACHED',
  'REQUESTING_QUOTES',
  'QUOTE_RECEIVED',
  'PASSENGER_CONFIRMATION',
  'BOOKING_CONFIRMED',
] as const;

export type WorkflowStatus = (typeof STATUS_ORDER)[number];
export type GroupStatus = WorkflowStatus | 'CANCELLED';
export const ALL_STATUSES: readonly GroupStatus[] = [...STATUS_ORDER, 'CANCELLED'];

export const STATUS_LABELS: Record<GroupStatus, string> = {
  GATHERING: 'Gathering Travellers',
  MIN_REACHED: 'Minimum Group Size Reached',
  REQUESTING_QUOTES: 'Requesting Airline Quotes',
  QUOTE_RECEIVED: 'Quote Received',
  PASSENGER_CONFIRMATION: 'Passenger Confirmation',
  BOOKING_CONFIRMED: 'Booking Confirmed',
  CANCELLED: 'Cancelled',
};

/**
 * Allowed manual (admin) transitions. Forward one step at a time, plus:
 * - a rejected quote sends the group back to REQUESTING_QUOTES,
 * - any non-final group can be cancelled.
 */
const TRANSITIONS: Record<GroupStatus, readonly GroupStatus[]> = {
  GATHERING: ['MIN_REACHED', 'CANCELLED'],
  MIN_REACHED: ['REQUESTING_QUOTES', 'GATHERING', 'CANCELLED'],
  REQUESTING_QUOTES: ['QUOTE_RECEIVED', 'CANCELLED'],
  QUOTE_RECEIVED: ['PASSENGER_CONFIRMATION', 'REQUESTING_QUOTES', 'CANCELLED'],
  PASSENGER_CONFIRMATION: ['BOOKING_CONFIRMED', 'REQUESTING_QUOTES', 'CANCELLED'],
  BOOKING_CONFIRMED: [],
  CANCELLED: [],
};

export function allowedTransitions(from: GroupStatus): readonly GroupStatus[] {
  return TRANSITIONS[from];
}

export function canTransition(from: GroupStatus, to: GroupStatus): boolean {
  return TRANSITIONS[from].includes(to);
}

export class InvalidTransitionError extends Error {
  constructor(
    readonly from: GroupStatus,
    readonly to: GroupStatus,
  ) {
    super(`Cannot move a group from ${from} to ${to}`);
    this.name = 'InvalidTransitionError';
  }
}

export function assertTransition(from: GroupStatus, to: GroupStatus): void {
  if (!canTransition(from, to)) throw new InvalidTransitionError(from, to);
}

/** Automatic status change after members join or leave. Only the first two stages move on their own. */
export function statusAfterHeadcountChange(
  status: GroupStatus,
  seatsTaken: number,
  minGroupSize: number,
): GroupStatus {
  if (status === 'GATHERING' && seatsTaken >= minGroupSize) return 'MIN_REACHED';
  if (status === 'MIN_REACHED' && seatsTaken < minGroupSize) return 'GATHERING';
  return status;
}

const JOINABLE: ReadonlySet<GroupStatus> = new Set([
  'GATHERING',
  'MIN_REACHED',
  'REQUESTING_QUOTES',
]);
const LEAVABLE: ReadonlySet<GroupStatus> = new Set([
  'GATHERING',
  'MIN_REACHED',
  'REQUESTING_QUOTES',
  'QUOTE_RECEIVED',
  'PASSENGER_CONFIRMATION',
]);

export const isOpenForJoining = (s: GroupStatus): boolean => JOINABLE.has(s);
export const isOpenForLeaving = (s: GroupStatus): boolean => LEAVABLE.has(s);

/** 0-based stage index for progress UIs; -1 for cancelled. */
export function stageIndex(s: GroupStatus): number {
  return s === 'CANCELLED' ? -1 : STATUS_ORDER.indexOf(s);
}
