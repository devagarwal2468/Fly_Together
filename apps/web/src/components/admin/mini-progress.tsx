/** 4px table progress bar plus "18/30" (spec §3.11). */
export function MiniProgress({ value, max, min }: { value: number; max: number; min: number }) {
  const pct = Math.min(value / Math.max(max, 1), 1);
  const reached = value >= min;
  return (
    <div className="flex items-center gap-2">
      <div className="h-1 w-16 overflow-hidden rounded-full bg-gray-100" aria-hidden>
        <div
          className={reached ? 'h-full bg-success-500' : 'h-full bg-orange-500'}
          style={{ width: `${pct * 100}%` }}
        />
      </div>
      <span className="tabular-nums text-navy-900">
        {value}/{max}
      </span>
    </div>
  );
}
