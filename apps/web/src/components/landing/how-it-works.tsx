import { ArrowRight } from 'lucide-react';
import Link from 'next/link';
import { SectionHeading } from './section-heading';

const STEPS = [
  {
    title: 'Find or start a group',
    body: 'Search your route and date. If a group already exists, join it. If not, start one in a minute. Joining is free.',
    detail: 'Gathering travellers',
  },
  {
    title: 'We ask airlines for a group fare',
    body: 'Airlines usually need about 10 travellers for a group booking. Once your group reaches its minimum, our team requests quotes.',
    detail: 'Minimum reached → requesting quotes',
  },
  {
    title: 'See the real quote, then decide',
    body: 'You see the airline’s fare, deposit, deadlines and cancellation terms. Confirm with names as on your ID, or decline. No pressure, no lock-in.',
    detail: 'Quote received → confirmation',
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
        <ol className="mt-10 grid gap-4 md:grid-cols-3 md:gap-6">
          {STEPS.map((s, i) => (
            <li
              key={s.title}
              className="relative rounded-xl border border-gray-200 bg-white p-6 shadow-xs"
            >
              <div className="flex items-center gap-3">
                <span className="grid size-8 place-items-center rounded-full bg-navy-50 font-display text-sm font-bold text-navy-900 ring-1 ring-navy-100">
                  {i + 1}
                </span>
                <span className="text-xs font-semibold tracking-wide text-gray-600">
                  {s.detail}
                </span>
              </div>
              <h3 className="mt-5 text-h4">{s.title}</h3>
              <p className="mt-2 text-sm leading-relaxed text-gray-600">{s.body}</p>
            </li>
          ))}
        </ol>
      </div>
    </section>
  );
}
