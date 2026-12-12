import type { ReactNode } from 'react';

/** Stat tile contract (spec §3.10): sentence-case label, display value, optional context line. */
export function StatTile({
  label,
  value,
  sub,
}: {
  label: string;
  value: ReactNode;
  sub?: ReactNode;
}) {
  return (
    <div className="flex min-h-28 flex-col rounded-xl border border-gray-200 bg-white p-5">
      <p className="text-sm text-gray-600">{label}</p>
      <p className="mt-2 font-display text-stat text-navy-950 tabular-nums">{value}</p>
      {sub ? <p className="mt-auto pt-2 text-sm text-gray-600">{sub}</p> : null}
    </div>
  );
}
