'use client';

import { Clock } from 'lucide-react';
import { cn } from '@/lib/cn';
import { describeDeadline } from '@/lib/countdown';
import { formatDeadline } from '@/lib/format';
import { useNow } from '@/lib/hooks/use-now';

/**
 * Countdown to a real deadline from the server (design spec §3.7). Shows relative and absolute
 * IST time, ticks once a minute (never seconds), and switches to `closedText` after expiry.
 * The first render shows only the absolute time so server and client markup agree.
 */
/** Beyond a week a day/hour countdown is noise; show the date alone. */
const FAR_MS = 7 * 86_400_000;

export function Countdown({
  deadline,
  label = 'Pool closes',
  closedText = 'Pool closed',
  className,
}: {
  deadline: string;
  label?: string;
  closedText?: string;
  className?: string;
}) {
  const now = useNow(60_000);

  const absolute = formatDeadline(deadline);
  const info = now ? describeDeadline(deadline, now) : null;
  const expired = info?.expired ?? false;
  const urgent = info?.urgent ?? false;

  return (
    <p
      className={cn(
        'flex items-start gap-1.5 text-sm font-medium',
        expired ? 'text-gray-600' : urgent ? 'text-warning-700' : 'text-navy-800',
        className,
      )}
    >
      <Clock aria-hidden className="mt-0.5 size-4 shrink-0" />
      <span suppressHydrationWarning>
        {expired ? (
          <>
            {closedText} <span className="text-gray-600">· {absolute}</span>
          </>
        ) : info?.urgent && info.isToday ? (
          <>
            {label} today {info.timeOfDay} IST
          </>
        ) : info && info.msLeft <= FAR_MS ? (
          <>
            {label} in <span className="font-semibold tabular-nums">{info.relative}</span>
            <span className="text-gray-600"> · {absolute}</span>
          </>
        ) : (
          <>
            {label} {absolute}
          </>
        )}
      </span>
    </p>
  );
}
