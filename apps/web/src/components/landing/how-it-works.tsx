import { ArrowRight, BadgeCheck, Send, UsersRound } from 'lucide-react';
import Link from 'next/link';
import { SectionHeading } from './section-heading';

const STEPS = [
  {
    title: 'Find or start a group',
    body: 'Search your route and date. If a group already exists, join it. If not, start one in a minute. Joining is free.',
    detail: 'Gathering travellers',
    icon: UsersRound,
  },
  {
    title: 'We ask airlines for a group fare',
    body: 'Airlines usually need about 10 travellers for a group booking. Once your group reaches its minimum, our team requests quotes.',
    detail: 'Minimum reached → requesting quotes',
    icon: Send,
  },
  {
    title: 'See the real quote, then decide',
    body: 'You see the airline’s fare, deposit, deadlines and cancellation terms. Confirm with names as on your ID, or decline. No pressure, no lock-in.',
    detail: 'Quote received → confirmation',
    icon: BadgeCheck,
  },
];

export function HowItWorks() {
  return (
    <section aria-labelledby="how-title" className="py-12 md:py-20 lg:py-28">
      <div className="container-page">
        <SectionHeading
          id="how-title"
          eyebrow="How it works"
          title="One route, one date, one group fare."
          action={
            <Link
              href="/how-it-works"
              className="inline-flex min-h-11 items-center gap-1.5 text-sm font-semibold text-navy-600 underline-offset-4 hover:text-navy-800 hover:underline"
            >
              See all six stages <ArrowRight aria-hidden className="size-4" />
            </Link>
          }
        />
        <ol className="relative mt-16 grid gap-12 md:grid-cols-3 md:gap-6 md:before:absolute md:before:inset-x-[16%] md:before:-top-6 md:before:border-t-2 md:before:border-dashed md:before:border-navy-200 md:before:content-['']">
          {STEPS.map((s, i) => {
            const Icon = s.icon;
            return (
              <li
                key={s.title}
                className="relative rounded-2xl bg-white p-6 text-center shadow-sm ring-1 ring-gray-200 sm:p-7"
              >
                <div className="relative mx-auto -mt-14 grid size-16 place-items-center rounded-2xl bg-navy-900 text-white shadow-lg ring-4 ring-white">
                  <Icon aria-hidden className="size-7" />
                  <span className="absolute -top-2 -right-2 grid size-6 place-items-center rounded-full bg-orange-500 font-display text-xs font-bold text-white ring-2 ring-white">
                    {i + 1}
                  </span>
                </div>
                <p className="mt-5 text-xs font-semibold tracking-wide text-orange-700 uppercase">
                  {s.detail}
                </p>
                <h3 className="mt-2 text-h4">{s.title}</h3>
                <p className="mt-2 text-sm leading-relaxed text-gray-600">{s.body}</p>
              </li>
            );
          })}
        </ol>
      </div>
    </section>
  );
}
