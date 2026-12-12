import { cn } from '@/lib/cn';

/**
 * Seats progress with a minimum-size marker (design spec §3.7). The text line is always present;
 * the bar is supplementary. Width animates via transform only.
 */
export function SeatProgress({
  seatsTaken,
  targetSize,
  minGroupSize,
  compact = false,
}: {
  seatsTaken: number;
  targetSize: number;
  minGroupSize: number;
  compact?: boolean;
}) {
  const target = Math.max(targetSize, 1);
  const pct = Math.min(seatsTaken / target, 1);
  const minPct = Math.min(minGroupSize / target, 1);
  const reached = seatsTaken >= minGroupSize;
  const remaining = Math.max(minGroupSize - seatsTaken, 0);
  const valueText = `${seatsTaken} of ${targetSize} travellers; minimum ${minGroupSize}`;
  return (
    <div className="space-y-2">
      <div className="flex items-baseline justify-between gap-3 text-sm">
        <p className="text-navy-900">
          <span className="font-display text-base font-bold tabular-nums">{seatsTaken}</span>
          <span className="text-gray-600"> of {targetSize} travellers</span>
        </p>
        {!compact ? (
          <p
            className={cn('text-right font-medium', reached ? 'text-success-700' : 'text-gray-600')}
          >
            {reached ? 'Minimum reached' : `${remaining} more to reach minimum`}
          </p>
        ) : null}
      </div>
      <div
        role="progressbar"
        aria-label="Travellers joined"
        aria-valuemin={0}
        aria-valuemax={targetSize}
        aria-valuenow={seatsTaken}
        aria-valuetext={valueText}
        className="relative h-2 w-full rounded-full bg-gray-100"
      >
        <div className="absolute inset-0 overflow-hidden rounded-full">
          <div
            className={cn(
              'h-full w-full origin-left rounded-full motion-safe:transition-transform motion-safe:duration-[var(--ft-dur-slower)] motion-safe:ease-[var(--ease-out)]',
              reached ? 'bg-success-500' : 'bg-orange-500',
            )}
            style={{ transform: `scaleX(${pct})` }}
          />
        </div>
        {minPct < 1 ? (
          <div
            aria-hidden
            className="absolute -top-1 h-4 w-0.5 -translate-x-1/2 rounded-full bg-navy-900"
            style={{ left: `${minPct * 100}%` }}
          />
        ) : null}
      </div>
      {!compact ? (
        <p aria-hidden className="relative h-4 text-xs text-gray-600">
          <span
            className="absolute -translate-x-1/2 whitespace-nowrap"
            style={{ left: `${Math.min(Math.max(minPct * 100, 6), 94)}%` }}
          >
            min {minGroupSize}
          </span>
        </p>
      ) : null}
    </div>
  );
}
