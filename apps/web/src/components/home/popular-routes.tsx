import type { FareDealDto } from '@ft/contracts';
import Link from 'next/link';
import { FillPhoto } from '@/components/ui/destination-photo';
import { addDaysIso, formatTravelDate, moneyText, todayIst } from '@/lib/format';
import { cityPhoto } from '@/lib/images';
import { searchFlights } from '@/lib/server/api/flights';

/** Routes with a licensed photo of the destination. Counts come from the live schedule. */
const ROUTES = [
  { from: 'DEL', fromName: 'Delhi', to: 'GOI,GOX', toName: 'Goa', photo: 'GOI' },
  { from: 'BLR', fromName: 'Bengaluru', to: 'PAT', toName: 'Patna', photo: 'PAT' },
  { from: 'BOM', fromName: 'Mumbai', to: 'VNS', toName: 'Varanasi', photo: 'VNS' },
  { from: 'DEL', fromName: 'Delhi', to: 'SXR', toName: 'Srinagar', photo: 'SXR' },
  { from: 'HYD', fromName: 'Hyderabad', to: 'CCU', toName: 'Kolkata', photo: 'CCU' },
  { from: 'BOM', fromName: 'Mumbai', to: 'COK', toName: 'Kochi', photo: 'COK' },
  { from: 'DEL', fromName: 'Delhi', to: 'UDR', toName: 'Udaipur', photo: 'UDR' },
  { from: 'BLR', fromName: 'Bengaluru', to: 'GAU', toName: 'Guwahati', photo: 'GAU' },
] as const;

const same = (a: string[], b: string) => a.join(',') === b;

/** Photo cards. A price shows only when it was checked recently (no new price search is made). */
export async function PopularRoutes({ deals }: { deals: FareDealDto[] }) {
  // Two weeks out: a date people actually plan for, inside the published schedule.
  const date = addDaysIso(todayIst(new Date()), 14);
  const counts = await Promise.all(
    ROUTES.map(async (r) => {
      const res = await searchFlights({ from: r.from, to: r.to, date });
      return res.ok && res.data.coverage === 'covered' ? res.data.summary.directPerWeek : null;
    }),
  );
  return (
    <section id="routes" aria-labelledby="routes-title" className="container-page">
      <div className="flex items-end justify-between gap-4">
        <h2 id="routes-title" className="text-h3 text-gray-900">
          Popular routes
        </h2>
        <Link href="/search" className="text-sm font-semibold text-blue-700 hover:text-blue-800">
          Search any route
        </Link>
      </div>
      <ul className="mt-6 grid grid-cols-2 gap-x-4 gap-y-7 md:grid-cols-4">
        {ROUTES.map((r, i) => {
          const p = cityPhoto(r.photo);
          const n = counts[i];
          const deal = deals.find((d) => same(d.from, r.from) && same(d.to, r.to));
          const href = `/search?${new URLSearchParams({
            from: r.from,
            to: r.to,
            date: deal?.date ?? date,
            seats: '1',
          })}`;
          return (
            <li key={r.from + r.to}>
              <Link href={href} className="group block">
                <div className="relative aspect-[4/3] overflow-hidden rounded-2xl bg-gray-100">
                  {p ? (
                    <FillPhoto
                      photo={p}
                      sizes="(min-width: 768px) 25vw, 50vw"
                      className="transition-transform duration-500 ease-[var(--ease-out)] group-hover:scale-[1.03]"
                    />
                  ) : null}
                  {deal?.level === 'low' ? (
                    <span className="absolute top-3 left-3 rounded-full bg-white/95 px-2.5 py-1 text-xs font-semibold text-success-700 shadow-xs">
                      Low price
                    </span>
                  ) : null}
                </div>
                <div className="mt-3 flex items-baseline justify-between gap-3">
                  <p className="truncate font-semibold text-gray-900">{r.toName}</p>
                  {deal ? (
                    <p className="shrink-0 text-sm font-semibold text-gray-900 tabular">
                      {moneyText(deal.lowest * 100, { round: true })}
                    </p>
                  ) : null}
                </div>
                <p className="mt-0.5 truncate text-sm text-gray-600">from {r.fromName}</p>
                {deal || n ? (
                  <p className="mt-0.5 truncate text-xs text-gray-500">
                    {deal ? `Price for ${formatTravelDate(deal.date)}` : `${n} flights a week`}
                  </p>
                ) : null}
              </Link>
            </li>
          );
        })}
      </ul>
    </section>
  );
}
