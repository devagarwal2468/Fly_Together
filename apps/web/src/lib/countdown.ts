import { formatTimeOfDay, TIME_ZONE } from './format';

export interface DeadlineInfo {
  expired: boolean;
  /** Less than 24 hours left. */
  urgent: boolean;
  /** Deadline falls on today's IST calendar date. */
  isToday: boolean;
  /** "3d 4h", "5h 45m", "20m"; empty when expired. */
  relative: string;
  /** "23:59" (IST). */
  timeOfDay: string;
  msLeft: number;
}

const dayKey = new Intl.DateTimeFormat('en-CA', {
  timeZone: TIME_ZONE,
  year: 'numeric',
  month: '2-digit',
  day: '2-digit',
});

/**
 * Describes a real, server-supplied deadline relative to a clock. Pure and deterministic; never
 * invents or resets a deadline. Invalid input is treated as expired.
 */
export function describeDeadline(deadlineIso: string, now: Date): DeadlineInfo {
  const deadline = new Date(deadlineIso);
  const ms = deadline.getTime() - now.getTime();
  if (Number.isNaN(ms) || ms <= 0) {
    return {
      expired: true,
      urgent: false,
      isToday: false,
      relative: '',
      timeOfDay: Number.isNaN(ms) ? '' : formatTimeOfDay(deadline),
      msLeft: 0,
    };
  }
  const totalMinutes = Math.floor(ms / 60_000);
  const days = Math.floor(totalMinutes / (24 * 60));
  const hours = Math.floor((totalMinutes % (24 * 60)) / 60);
  const minutes = totalMinutes % 60;
  let relative: string;
  if (days > 0) relative = `${days}d ${hours}h`;
  else if (hours > 0) relative = `${hours}h ${minutes}m`;
  else relative = `${Math.max(minutes, 1)}m`;
  return {
    expired: false,
    urgent: days === 0,
    isToday: dayKey.format(deadline) === dayKey.format(now),
    relative,
    timeOfDay: formatTimeOfDay(deadline),
    msLeft: ms,
  };
}
