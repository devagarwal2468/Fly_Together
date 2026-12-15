import { STATUS_LABELS, STATUS_ORDER } from '@ft/domain';
import { BadgeCheck, IdCard, Info, Users } from 'lucide-react';
import type { Metadata } from 'next';
import { PageHeader } from '@/components/content/page-header';
import { Faq } from '@/components/landing/faq';
import { Prose } from '@/components/content/prose';
import { StatusTimeline } from '@/components/groups/status-timeline';
import { ButtonLink } from '@/components/ui/button';
import { Money } from '@/components/ui/money';
import { PLATFORM_FEE_PER_SEAT_PAISE } from '@/lib/savings';
import { STAGE_DESCRIPTIONS } from '@/lib/status';

export const metadata: Metadata = {
  title: 'How it works',
  description:
    'The six stages of a FlyTogether group, how airline group quotes work, what the Estimate and Airline quote labels mean, and what we charge.',
};

/** What a member does at each stage. Plain statements of the MVP flow, no promised timings. */
const YOUR_PART: Record<(typeof STATUS_ORDER)[number], string> = {
  GATHERING:
    'Join with the number of seats you need, or start the group yourself. You can leave at any time.',
  MIN_REACHED:
    'Nothing yet. Share the group with family and friends flying the same route if you like.',
  REQUESTING_QUOTES:
    'Wait for the quote. How long airlines take varies, so we notify you when a quote arrives instead of promising a date.',
  QUOTE_RECEIVED:
    'Read the fare, deposit, deadlines and cancellation terms. Decide before the quote’s validity time, shown in IST.',
  PASSENGER_CONFIRMATION:
    'Confirm your seats and type each traveller’s name exactly as on their government photo ID, or decline.',
  BOOKING_CONFIRMED:
    'In this MVP the booking is recorded only. No ticket is issued and no money moves.',
};

export default function HowItWorksPage() {
  return (
    <>
      <PageHeader
        eyebrow="How it works"
        title="From a route and a date to a group fare."
        lead="FlyTogether pools travellers who fly the same route on the same date, so our team can ask airlines for a group fare. You see every number and every condition before you commit to anything."
      >
        <div className="mt-6 flex flex-wrap gap-3">
          <ButtonLink href="/search" variant="primary">
            Find a group
          </ButtonLink>
          <ButtonLink href="/groups/new" variant="secondary">
            Start a group
          </ButtonLink>
        </div>
      </PageHeader>

      <section aria-labelledby="stages-title" className="py-12 md:py-20">
        <div className="container-page">
          <div className="max-w-[42rem]">
            <p className="text-xs font-semibold tracking-[0.08em] text-blue-700 uppercase">
              Six stages
            </p>
            <h2 id="stages-title" className="mt-2 text-h2">
              Every group moves through the same steps.
            </h2>
            <p className="mt-3 text-gray-600">
              Each group page shows this timeline, so you always know what is happening, what comes
              next and whether you need to do anything.
            </p>
          </div>

          <figure className="mt-10 rounded-2xl border border-gray-200 bg-white p-5 shadow-sm sm:p-8">
            <StatusTimeline status="QUOTE_RECEIVED" />
            <figcaption className="mt-6 border-t border-gray-100 pt-4 text-sm text-gray-600">
              Example: a group that has received an airline quote. Members are now reviewing it.
            </figcaption>
          </figure>

          <ol className="mt-10 grid gap-4 md:grid-cols-2 lg:grid-cols-3">
            {STATUS_ORDER.map((s, i) => (
              <li key={s} className="rounded-xl border border-gray-200 bg-white p-6">
                <div className="flex items-center gap-3">
                  <span className="grid size-8 shrink-0 place-items-center rounded-full bg-navy-50 font-display text-sm font-bold text-navy-900 ring-1 ring-navy-100">
                    {i + 1}
                  </span>
                  <h3 className="text-h4">{STATUS_LABELS[s]}</h3>
                </div>
                <p className="mt-3 text-sm leading-relaxed text-gray-700">
                  {STAGE_DESCRIPTIONS[s]}
                </p>
                <p className="mt-3 border-t border-gray-100 pt-3 text-sm leading-relaxed text-gray-600">
                  <span className="font-semibold text-navy-900">Your part: </span>
                  {YOUR_PART[s]}
                </p>
              </li>
            ))}
          </ol>
          <p className="mt-6 max-w-[42rem] text-sm text-gray-600">
            A group can also be <strong className="font-semibold text-navy-900">closed</strong>{' '}
            before booking, for example if the minimum is not reached by the deadline or no quote
            works for the members. Nobody is charged when that happens.
          </p>
        </div>
      </section>

      <section
        id="fares"
        aria-labelledby="fares-title"
        className="scroll-mt-24 border-t border-gray-200 bg-gray-50 py-12 md:py-20"
      >
        <div className="container-page grid gap-10 lg:grid-cols-[minmax(0,1fr)_22rem] lg:gap-16">
          <div>
            <p className="text-xs font-semibold tracking-[0.08em] text-blue-700 uppercase">Fares</p>
            <h2 id="fares-title" className="mt-2 text-h2">
              Every price says what it is.
            </h2>
            <Prose className="mt-2">
              <p>
                Before an airline quotes, any fare you see is an <strong>estimate</strong>.
                Estimates carry an Estimate label; tap it to see where the number came from and when
                it was checked. Once our team enters an airline’s offer, the fare carries an{' '}
                <strong>Airline quote</strong> label with the time it is valid until, in IST.
              </p>
              <h3>What we charge</h3>
              <p>
                FlyTogether adds a service fee of{' '}
                <Money
                  amount={PLATFORM_FEE_PER_SEAT_PAISE}
                  size="inline"
                  className="[&>[data-money]]:text-navy-900"
                />{' '}
                per seat. It is included in every per-person total we show, from the first card you
                see. There are no extra fees added at a later step. In this MVP nothing is actually
                charged.
              </p>
              <h3>Discounts are not guaranteed</h3>
              <p>
                Airlines set group fares, and they can be higher than individual fares, especially
                during sales. When we show a possible saving before a quote, it is an estimate with
                its basis stated, and we say “could”, never “will”. If the quote does not work for
                you, decline it.
              </p>
              <h3>Group size</h3>
              <p>
                Airlines usually treat about 10 or more travellers on the same flight as a group.
                Some accept fewer. Each group shows its own minimum and the seats joined so far.
              </p>
              <h3>Names must match government ID</h3>
              <p>
                When you confirm, you type each traveller’s full name exactly as printed on the
                photo ID they will carry to the airport. Most airlines do not allow name changes
                after names are sent to them, so you confirm the names yourself; the box is never
                pre-ticked.
              </p>
            </Prose>
          </div>

          <aside aria-label="Examples of fare labels" className="space-y-4 lg:pt-20">
            <div className="rounded-xl border border-gray-200 bg-white p-5 shadow-xs">
              <p className="flex items-center gap-2 text-sm font-semibold text-navy-950">
                <Info aria-hidden className="size-4 text-navy-500" /> Before a quote
              </p>
              <div className="mt-3">
                <Money
                  amount={1_200_000}
                  kind="estimate"
                  per="person"
                  size="lg"
                  basis="Example only: target group fare plus our service fee"
                />
              </div>
              <p className="mt-2 text-sm text-gray-600">
                An estimate. The airline may quote higher or lower.
              </p>
            </div>
            <div className="rounded-xl border border-gray-200 bg-white p-5 shadow-xs">
              <p className="flex items-center gap-2 text-sm font-semibold text-navy-950">
                <BadgeCheck aria-hidden className="size-4 text-success-600" /> After a quote
              </p>
              <div className="mt-3 flex flex-wrap items-baseline gap-x-1.5 gap-y-2">
                <Money amount={1_248_000} kind="quote" per="person" size="lg" />
                <span className="inline-flex items-center gap-1 rounded-sm border border-success-200 bg-success-50 px-1.5 py-0.5 text-xs font-semibold text-success-700">
                  <BadgeCheck aria-hidden className="size-3.5" />
                  Airline quote · valid till a stated IST time
                </span>
              </div>
              <p className="mt-2 text-sm text-gray-600">
                The airline’s offer, with its validity, deposit and terms.
              </p>
            </div>
            <ul className="space-y-3 rounded-xl border border-gray-200 bg-white p-5 text-sm text-gray-700 shadow-xs">
              <li className="flex gap-2.5">
                <Users aria-hidden className="mt-0.5 size-4 shrink-0 text-navy-500" />
                Joining is free and you can leave before you confirm.
              </li>
              <li className="flex gap-2.5">
                <IdCard aria-hidden className="mt-0.5 size-4 shrink-0 text-navy-500" />
                Names are confirmed by you, exactly as on ID.
              </li>
            </ul>
            <p className="text-xs text-gray-600">
              Amounts in these two cards are examples, not real fares.
            </p>
          </aside>
        </div>
      </section>
      <Faq />
    </>
  );
}
