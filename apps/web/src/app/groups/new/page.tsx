import { resolveCity, MAX_SEATS_PER_BOOKING } from '@ft/domain';
import type { Metadata } from 'next';
import { Suspense } from 'react';
import { CreateGroupForm } from '@/components/groups/create-group-form';
import { VerifyPhoneCallout } from '@/components/phone/verify-phone-callout';
import { ServiceUnavailable } from '@/components/ui/service-unavailable';
import { requireUser } from '@/lib/server/session';

export const metadata: Metadata = {
  title: 'Start a group',
  description: 'Start a travel group for your route and date. Free, and no commitment.',
};

const first = (v: string | string[] | undefined) => (Array.isArray(v) ? v[0] : v);

async function CreateBody({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const sp = await searchParams;
  const user = await requireUser('/groups/new');
  if (!user) return <ServiceUnavailable retryHref="/groups/new" />;
  if (!user.phoneVerifiedAt) {
    // F6: come back to this form, with the route and date the person had chosen.
    const keep = new URLSearchParams();
    for (const k of ['from', 'to', 'date', 'seats']) {
      const v = first(sp[k]);
      if (v) keep.set(k, v.slice(0, 60));
    }
    const qs = keep.toString();
    const back = qs ? `/groups/new?${qs}` : '/groups/new';
    return <VerifyPhoneCallout next={back} purpose="create" />;
  }
  const date = first(sp.date);
  const seats = Number(first(sp.seats));
  return (
    <CreateGroupForm
      defaults={{
        from: resolveCity(first(sp.from) ?? '')?.code ?? null,
        to: resolveCity(first(sp.to) ?? '')?.code ?? null,
        date: date && /^\d{4}-\d{2}-\d{2}$/.test(date) ? date : null,
        seats: Number.isInteger(seats) && seats >= 1 && seats <= MAX_SEATS_PER_BOOKING ? seats : 1,
        phone: user.phone ? user.phone.replace(/^\+91/, '') : null,
      }}
    />
  );
}

const NEXT = [
  'Your group is listed for others searching this route and date.',
  'Travellers join for free. You get a notification each time.',
  'At the minimum size (usually 10), our team requests airline quotes.',
  'You see the quote and terms, then confirm with names as on ID, or decline.',
];

export default function NewGroupPage({ searchParams }: PageProps<'/groups/new'>) {
  return (
    <div className="bg-gray-50">
      <div className="container-page py-8 sm:py-12">
        <p className="text-xs font-semibold tracking-[0.08em] text-orange-700 uppercase">
          Start a group
        </p>
        <h1 className="mt-2 text-h2 sm:text-h1">Start a group for your trip</h1>
        <p className="mt-2 max-w-2xl text-gray-600">
          If a group already exists for your route and date, we will point you to it so demand
          isn&apos;t split.
        </p>
        <div className="mt-8 grid gap-8 lg:grid-cols-12">
          <div className="lg:col-span-8">
            <Suspense
              fallback={
                <div
                  className="h-[36rem] rounded-xl bg-gray-100"
                  aria-busy="true"
                  aria-label="Loading form"
                />
              }
            >
              <CreateBody searchParams={searchParams} />
            </Suspense>
          </div>
          <aside className="lg:col-span-4" aria-labelledby="after-title">
            <div className="rounded-xl border border-gray-200 bg-white p-6 shadow-xs lg:sticky lg:top-[88px]">
              <h2 id="after-title" className="text-h4">
                What happens after you create it
              </h2>
              <ol className="mt-4 space-y-4">
                {NEXT.map((t, i) => (
                  <li key={t} className="flex gap-3 text-sm text-gray-700">
                    <span className="grid size-6 shrink-0 place-items-center rounded-full bg-navy-50 text-xs font-bold text-navy-900">
                      {i + 1}
                    </span>
                    {t}
                  </li>
                ))}
              </ol>
            </div>
          </aside>
        </div>
      </div>
    </div>
  );
}
