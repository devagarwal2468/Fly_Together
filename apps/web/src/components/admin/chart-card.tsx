import { ChevronDown } from 'lucide-react';
import type { ReactNode } from 'react';
import { formatCount } from '@/lib/format';

/** Chart panel: title, one-line description, the chart, and a real table behind "View as table". */
export function ChartCard({
  title,
  description,
  columns,
  rows,
  children,
  empty,
}: {
  title: string;
  description?: string;
  columns: [string, string];
  rows: Array<{ key: string; label: string; value: number; extra?: string }>;
  children: ReactNode;
  empty?: boolean;
}) {
  return (
    <section className="rounded-xl border border-gray-200 bg-white p-5" aria-label={title}>
      <h2 className="text-h4">{title}</h2>
      {description ? <p className="mt-1 text-sm text-gray-600">{description}</p> : null}
      <div className="mt-4" aria-hidden={empty ? undefined : true}>
        {empty ? <p className="py-10 text-center text-sm text-gray-600">No data yet.</p> : children}
      </div>
      <details className="group mt-3 border-t border-gray-100 pt-2">
        <summary className="inline-flex min-h-11 cursor-pointer items-center gap-1.5 text-sm font-semibold text-navy-600 hover:text-navy-800">
          View as table
          <ChevronDown aria-hidden className="size-4 transition-transform group-open:rotate-180" />
        </summary>
        <table className="mt-2 w-full text-sm">
          <caption className="sr-only">{title}</caption>
          <thead>
            <tr className="bg-gray-50 text-left text-xs font-semibold text-gray-600">
              <th scope="col" className="px-3 py-2">
                {columns[0]}
              </th>
              <th scope="col" className="px-3 py-2 text-right">
                {columns[1]}
              </th>
            </tr>
          </thead>
          <tbody className="divide-y divide-gray-200">
            {rows.map((r) => (
              <tr key={r.key}>
                <th scope="row" className="px-3 py-2 text-left font-medium text-navy-900">
                  {r.label}
                </th>
                <td className="px-3 py-2 text-right tabular-nums text-navy-900">
                  {formatCount(r.value)}
                  {r.extra ? <span className="ml-2 text-gray-600">{r.extra}</span> : null}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </details>
    </section>
  );
}
