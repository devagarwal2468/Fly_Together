import type { Metadata } from 'next';
import { io } from 'next/cache';
import Link from 'next/link';
import { Suspense } from 'react';
import { ArrowRight, BadgeIndianRupee, Sparkles, TrendingDown, Users } from 'lucide-react';
import { ButtonLink } from '@/components/ui/button';
import { Money } from '@/components/ui/money';
import { OFFERS } from '@/content/offers';
import { cityShortName } from '@/lib/cities';
import { formatTimeOfDay, formatTravelDate, moneyText } from '@/lib/format';
import { PLATFORM_FEE_PER_SEAT_PAISE } from '@/lib/savings';
import { getDeals } from '@/lib/server/api/flights';

export const metadata: Metadata = {
  title: 'Offers and ways to save',
  description:
    'Routes with low prices right now, how airline group fares work, and what FlyTogether costs.',
};

const rupees = (n: number) => moneyText(n * 100, { round: true });
/** A city with several airports is named once ("Goa" for GOI,GOX). */
const place = (codes: string[], city?: string) => city ?? cityShortName(codes[0]!);

function Fact({ value, label }: { value: string; label: string }) {
  return (
    <div className="flex items-baseline gap-4 border-t border-white/20 pt-4 first:border-t-0 first:pt-0">
      <dt className="w-20 shrink-0 text-3xl font-bold tabular">{value}</dt>
      <dd className="text-sm leading-snug text-sun-50">{label}</dd>
    </div>
  );
}

async function Deals() {
  await io();
  const res = await getDeals();
  const deals = res.ok ? res.data.deals : [];
  if (deals.length === 0) {
    return (
      <div className="rounded-3xl border border-dashed border-gray-300 bg-white p-8 text-center">
        <p className="font-semibold text-gray-900">No price checks in the last few hours</p>
        <p className="mx-auto mt-1 max-w-md text-sm text-gray-600">
          Search any route: its live price shows here for six hours, so others can see it too. We
          never show a price we did not check.
        </p>
        <ButtonLink href="/search" variant="accent" className="mt-5">
          Search a route
        </ButtonLink>
      </div>
    );
  }
  return (
    <ul className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
      {deals.map((d) => {
        const href = `/search?${new URLSearchParams({
          from: d.from.join(','),
          to: d.to.join(','),
          date: d.date,
          seats: '1',
          sort: 'cheapest',
        })}`;
        const low = d.level === 'low';
        return (
          <li key={`${d.from}|${d.to}|${d.date}`}>
            <Link
              href={href}
              className="group flex h-full flex-col rounded-3xl border border-gray-200 bg-white p-5 transition-[border-color,box-shadow] hover:border-gray-300 hover:shadow-[0_8px_30px_rgb(14_21_36/0.08)]"
            >
              <div className="flex items-center justify-between gap-3">
                <p className="truncate font-semibold text-gray-900">
                  {place(d.from, d.fromCity)} → {place(d.to, d.toCity)}
                </p>
                {d.level ? (
                  <span
                    className={
                      low
                        ? 'shrink-0 rounded-full bg-success-50 px-2.5 py-0.5 text-xs font-semibold text-success-700'
                        : 'shrink-0 rounded-full bg-gray-100 px-2.5 py-0.5 text-xs font-medium text-gray-600'
                    }
                  >
                    {low ? 'Low price' : `${d.level[0]!.toUpperCase()}${d.level.slice(1)} price`}
                  </span>
                ) : null}
              </div>
              <p className="mt-1 text-sm text-gray-500">{formatTravelDate(d.date)} · one way</p>
              <p
                className={`mt-4 text-3xl font-semibold tabular ${low ? 'text-success-700' : 'text-gray-900'}`}
              >
                {rupees(d.lowest)}
              </p>
              <p className="mt-1 text-sm text-gray-600">
                {d.typicalLow && d.typicalHigh
                  ? `Usually ${rupees(d.typicalLow)}–${rupees(d.typicalHigh).replace('₹', '')}`
                  : 'Lowest price found'}
                {d.belowTypicalBy > 0 ? (
                  <span className="font-medium text-success-700">
                    {' '}
                    · {rupees(d.belowTypicalBy)} below usual
                  </span>
                ) : null}
              </p>
              <div className="mt-5 flex items-center justify-between border-t border-gray-100 pt-4 text-xs text-gray-500">
                <span>Checked {formatTimeOfDay(d.retrievedAt)} IST · Google Flights</span>
                <ArrowRight
                  aria-hidden
                  className="size-4 text-blue-600 transition-transform group-hover:translate-x-0.5"
                />
              </div>
            </Link>
          </li>
        );
      })}
    </ul>
  );
}

export default function OffersPage() {
  return (
    <>
      <header className="relative overflow-hidden border-b border-sun-100 bg-gradient-to-br from-sun-50 via-white to-blue-50">
        <div className="container-page grid items-center gap-10 py-12 md:py-16 lg:grid-cols-[minmax(0,1fr)_26rem]">
          <div>
            <p className="inline-flex items-center gap-2 rounded-full bg-white px-3 py-1 text-sm font-semibold text-sun-700 shadow-xs ring-1 ring-sun-100">
              <Sparkles aria-hidden className="size-4" />
              Offers
            </p>
            <h1 className="mt-4 text-h1 text-balance text-gray-900 md:text-[2.75rem] md:leading-[1.1]">
              Pay less. Fly together.
            </h1>
            <p className="mt-4 max-w-xl text-lg text-pretty text-gray-600">
              Low prices we checked today, real airline group fares, and a fee you see up front. No
              made-up discounts.
            </p>
            <div className="mt-7 flex flex-wrap gap-3">
              <ButtonLink href="/search" variant="accent">
                Search a route
              </ButtonLink>
              <ButtonLink href="/groups/new" variant="secondary">
                Start a group
              </ButtonLink>
            </div>
          </div>
          <dl
            aria-label="What it costs"
            className="relative overflow-hidden rounded-3xl bg-gradient-to-br from-sun-500 to-sun-700 p-7 text-white shadow-[0_20px_50px_-12px_rgb(194_65_12/0.45)]"
          >
            <span
              aria-hidden
              className="pointer-events-none absolute -top-16 -right-16 size-48 rounded-full bg-white/10"
            />
            <span
              aria-hidden
              className="pointer-events-none absolute -bottom-20 -left-10 size-40 rounded-full bg-white/5"
            />
            <p className="relative text-sm font-semibold tracking-wide text-sun-100 uppercase">
              FlyTogether in three numbers
            </p>
            <div className="relative mt-5 space-y-4">
              <Fact value="₹0" label="to start or join a group" />
              <Fact
                value="10+"
                label="travellers on one flight count as a group at Air India and Air India Express"
              />
              <Fact
                value={rupees(PLATFORM_FEE_PER_SEAT_PAISE / 100)}
                label="per seat, only if you accept the quote"
              />
            </div>
          </dl>
        </div>
      </header>

      <div className="container-page space-y-16 py-12 md:space-y-20 md:py-16">
        {OFFERS.length ? (
          <section aria-labelledby="our-offers" className="space-y-6">
            <h2 id="our-offers" className="text-h3 text-gray-900">
              Current offers
            </h2>
            <ul className="grid gap-4 md:grid-cols-2">
              {OFFERS.map((o) => (
                <li
                  key={o.title}
                  className="rounded-3xl border border-sun-200 bg-gradient-to-br from-sun-50 to-white p-6"
                >
                  <p className="text-lg font-semibold text-gray-900">{o.title}</p>
                  <p className="mt-2 text-sm text-gray-700">{o.body}</p>
                  <p className="mt-3 text-xs text-gray-500">{o.terms}</p>
                  {o.href && o.cta ? (
                    <ButtonLink href={o.href} variant="accent" size="sm" className="mt-5">
                      {o.cta}
                    </ButtonLink>
                  ) : null}
                </li>
              ))}
            </ul>
          </section>
        ) : null}

        <section aria-labelledby="deals-title" className="space-y-6">
          <div className="flex flex-wrap items-end justify-between gap-3">
            <div>
              <h2 id="deals-title" className="flex items-center gap-2 text-h3 text-gray-900">
                <TrendingDown aria-hidden className="size-6 text-success-600" />
                Prices checked today
              </h2>
              <p className="mt-1 text-sm text-gray-600">
                From Google Flights in the last six hours. Routes Google marks as low come first, in
                green.
              </p>
            </div>
          </div>
          <Suspense
            fallback={
              <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3" aria-busy="true">
                {[0, 1, 2].map((i) => (
                  <div key={i} className="h-52 animate-pulse rounded-3xl bg-gray-100" />
                ))}
              </div>
            }
          >
            <Deals />
          </Suspense>
        </section>

        <section aria-labelledby="group-title" className="grid gap-4 lg:grid-cols-2">
          <div className="rounded-3xl border border-sun-100 bg-sun-50 p-7">
            <span
              aria-hidden
              className="grid size-11 place-items-center rounded-2xl bg-white text-sun-600 shadow-xs"
            >
              <Users className="size-5" />
            </span>
            <h2 id="group-title" className="mt-5 text-h3 text-gray-900">
              Group fares for 10 or more
            </h2>
            <p className="mt-2 text-gray-700">
              Air India and Air India Express treat 10 or more people on the same flight as a group,
              and quote a group fare through their group desks. A group fare can be lower or higher
              than single tickets: you see the real quote before you pay anything.
            </p>
            <ButtonLink href="/groups/new" variant="accent" className="mt-6">
              Start a group
            </ButtonLink>
          </div>
          <div className="rounded-3xl border border-blue-100 bg-blue-50 p-7">
            <span
              aria-hidden
              className="grid size-11 place-items-center rounded-2xl bg-white text-blue-600 shadow-xs"
            >
              <BadgeIndianRupee className="size-5" />
            </span>
            <h2 className="mt-5 text-h3 text-gray-900">Free until you say yes</h2>
            <ul className="mt-3 space-y-2 text-gray-700">
              <li>Starting a group: free.</li>
              <li>Joining a group: free, and you can leave before you confirm.</li>
              <li>
                Only if you accept the airline&apos;s quote: the fare plus our{' '}
                <Money amount={PLATFORM_FEE_PER_SEAT_PAISE} size="inline" /> per seat.
              </li>
            </ul>
            <ButtonLink href="/how-it-works" variant="secondary" className="mt-6">
              How it works
            </ButtonLink>
          </div>
        </section>
      </div>
    </>
  );
}
