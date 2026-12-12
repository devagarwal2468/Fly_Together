import { BusinessRuleError } from '@ft/platform';
import type { IsoDate } from '@ft/domain';

const MS_PER_DAY = 86_400_000;
/** India Standard Time is UTC+05:30 all year (no daylight saving). */
const IST_OFFSET_MS = (5 * 60 + 30) * 60_000;
const MIN_LEAD_MS = 24 * 3_600_000;

/** Today's calendar date in India. */
export function istToday(now: Date): IsoDate {
  return new Date(now.getTime() + IST_OFFSET_MS).toISOString().slice(0, 10);
}

export function addDays(date: IsoDate, days: number): IsoDate {
  return new Date(Date.parse(`${date}T00:00:00Z`) + days * MS_PER_DAY).toISOString().slice(0, 10);
}

/** 23:59 IST on the given calendar day, as an absolute instant. */
export function istEndOfDay(date: IsoDate): Date {
  return new Date(Date.parse(`${date}T23:59:00Z`) - IST_OFFSET_MS);
}

/**
 * Booking deadline = travel date minus `daysBefore` days at 23:59 IST, but never sooner than
 * now + 24h so travellers always get a day to join. If even that would land after the eve of
 * departure (23:59 IST the day before travel) the group cannot be formed: TRAVEL_TOO_SOON.
 */
export function computeBookingDeadline(i: {
  travelDate: IsoDate;
  daysBefore: number;
  now: Date;
}): Date {
  const earliest = i.now.getTime() + MIN_LEAD_MS;
  const latest = istEndOfDay(addDays(i.travelDate, -1)).getTime();
  if (earliest > latest) {
    throw new BusinessRuleError(
      'TRAVEL_TOO_SOON',
      'This travel date is too close to form a group. Choose a date at least two days away.',
    );
  }
  const preferred = istEndOfDay(addDays(i.travelDate, -Math.max(1, i.daysBefore))).getTime();
  return new Date(Math.max(preferred, earliest));
}

/** Travel (and return) dates must be today or later in India and inside the airline booking horizon. */
export function assertTravelDatesAllowed(i: {
  travelDate: IsoDate;
  returnDate: IsoDate | null;
  now: Date;
  horizonDays: number;
}): void {
  const today = istToday(i.now);
  if (i.travelDate < today) {
    throw new BusinessRuleError('TRAVEL_DATE_IN_PAST', 'The travel date is in the past.');
  }
  const lastBookable = addDays(today, i.horizonDays);
  if (i.travelDate > lastBookable || (i.returnDate != null && i.returnDate > lastBookable)) {
    throw new BusinessRuleError(
      'TRAVEL_DATE_BEYOND_HORIZON',
      `Airlines only sell tickets up to ${i.horizonDays} days ahead. Choose a date on or before ${lastBookable}.`,
    );
  }
}
