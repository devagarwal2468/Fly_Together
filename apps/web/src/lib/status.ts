import { STATUS_LABELS, STATUS_ORDER, stageIndex, type GroupStatus } from '@ft/domain';

export type StageState = 'complete' | 'current' | 'upcoming' | 'blocked';

export interface TimelineStage {
  status: (typeof STATUS_ORDER)[number];
  label: string;
  description: string;
  state: StageState;
}

/** Truthful, generic copy. Durations are not promised because they depend on airlines. */
export const STAGE_DESCRIPTIONS: Record<(typeof STATUS_ORDER)[number], string> = {
  GATHERING: 'Travellers on this route and date join for free.',
  MIN_REACHED: 'Enough travellers have joined to ask airlines for a group fare.',
  REQUESTING_QUOTES: 'Our team has asked airlines for a group quote.',
  QUOTE_RECEIVED: 'An airline quote is in. Members review the fare and terms.',
  PASSENGER_CONFIRMATION: 'Members confirm seats and give names exactly as on government ID.',
  BOOKING_CONFIRMED: 'The group booking is recorded. In this MVP no ticket is issued.',
};

const KNOWN = new Set<string>([...STATUS_ORDER, 'CANCELLED']);

export function asGroupStatus(status: string): GroupStatus {
  return (KNOWN.has(status) ? status : 'GATHERING') as GroupStatus;
}

export function statusLabel(status: string): string {
  return STATUS_LABELS[asGroupStatus(status)];
}

/** Short labels for pills on cards. */
export const STATUS_SHORT: Record<GroupStatus, string> = {
  GATHERING: 'Gathering',
  MIN_REACHED: 'Minimum reached',
  REQUESTING_QUOTES: 'Requesting quotes',
  QUOTE_RECEIVED: 'Quote received',
  PASSENGER_CONFIRMATION: 'Confirming',
  BOOKING_CONFIRMED: 'Booked',
  CANCELLED: 'Closed',
};

export function buildTimeline(
  status: string,
  opts: { cancelledAfter?: string | null } = {},
): TimelineStage[] {
  const s = asGroupStatus(status);
  const current = stageIndex(s);
  const blockedAt =
    s === 'CANCELLED'
      ? opts.cancelledAfter
        ? Math.min(stageIndex(asGroupStatus(opts.cancelledAfter)) + 1, STATUS_ORDER.length - 1)
        : 0
      : -1;
  const finalDone = s === 'BOOKING_CONFIRMED';
  return STATUS_ORDER.map((st, i) => {
    let state: StageState;
    if (blockedAt >= 0)
      state = i < blockedAt ? 'complete' : i === blockedAt ? 'blocked' : 'upcoming';
    else if (i < current || (finalDone && i === current)) state = 'complete';
    else if (i === current) state = 'current';
    else state = 'upcoming';
    return { status: st, label: STATUS_LABELS[st], description: STAGE_DESCRIPTIONS[st], state };
  });
}

export type Tone = 'navy' | 'success' | 'info' | 'warning' | 'success-solid' | 'neutral';

export function statusTone(status: string): Tone {
  switch (asGroupStatus(status)) {
    case 'GATHERING':
      return 'navy';
    case 'MIN_REACHED':
    case 'QUOTE_RECEIVED':
      return 'success';
    case 'REQUESTING_QUOTES':
      return 'info';
    case 'PASSENGER_CONFIRMATION':
      return 'warning';
    case 'BOOKING_CONFIRMED':
      return 'success-solid';
    case 'CANCELLED':
      return 'neutral';
  }
}
