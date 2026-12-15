import Link from 'next/link';
import { FillPhoto } from '@/components/ui/destination-photo';
import { addDaysIso, todayIst } from '@/lib/format';
import { cityPhoto } from '@/lib/images';
import { searchFlights } from '@/lib/server/api/flights';

/** Routes with a licensed photo of the destination. The counts come from the live schedule. */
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

export async function PopularRoutes() {
  // Two weeks out: a date people actually plan for, inside the published schedule.
  const date = addDaysIso(todayIst(new Date()), 14);
  const counts = await Promise.all(
    ROUTES.map(async (r) => {
      const res = await searchFlights({ from: r.from, to: r.to, date });
      return res.ok && res.data.coverage === 'covered' ? res.data.summary.directPerWeek : null;
    }),
  );
  return (
    <section aria-labelledby="routes-title" className="container-page">
      <h2 id="routes-title" className="text-h3 text-gray-900">
        Popular routes
      </h2>
      <ul className="mt-6 grid grid-cols-2 gap-x-4 gap-y-8 md:grid-cols-4">
        {ROUTES.map((r, i) => {
          const p = cityPhoto(r.photo);
          const n = counts[i];
          const href = `/search?${new URLSearchParams({ from: r.from, to: r.to, date, seats: '1' })}`;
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
                </div>
                <p className="mt-3 font-medium text-gray-900">{r.toName}</p>
                <p className="text-sm text-gray-500">
                  from {r.fromName}
                  {n === null
                    ? ''
                    : n > 0
                      ? ` · ${n} direct flights a week`
                      : ' · with a connection'}
                </p>
              </Link>
            </li>
          );
        })}
      </ul>
    </section>
  );
}
