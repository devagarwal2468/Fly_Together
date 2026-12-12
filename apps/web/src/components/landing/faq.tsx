import { ChevronDown } from 'lucide-react';
import Link from 'next/link';
import type { ReactNode } from 'react';
import { SectionHeading } from './section-heading';

const FAQS: Array<{ q: string; a: ReactNode }> = [
  {
    q: 'Is joining a group free?',
    a: 'Yes. Joining, leaving and watching a group cost nothing. In this MVP no money is collected at any step.',
  },
  {
    q: 'How do airline group quotes work?',
    a: 'When a group reaches its minimum size, our team asks airlines for a group fare. The airline sets the price, the deposit, the deadlines for names and payment, and the cancellation rules. We show you all of it before you decide.',
  },
  {
    q: 'Is a discount guaranteed?',
    a: 'No. Group fares are not always lower than individual fares, especially during sales. Any saving we show before a quote is an estimate with its basis stated. If the quote is not better for you, decline it.',
  },
  {
    q: 'How many people does a group need?',
    a: 'Airlines usually treat 10 or more travellers on the same flight as a group. Some airlines accept fewer. Each group shows its own minimum.',
  },
  {
    q: 'Why must names match my ID exactly?',
    a: 'Airlines check names at the airport against government photo ID, and most do not allow name changes after names are sent to them. You confirm each name yourself; the confirmation box is never pre-ticked.',
  },
  {
    q: 'What about refunds and cancellations?',
    a: (
      <>
        Before you confirm, you can leave any time. After an airline quote is confirmed, the
        airline&apos;s group rules apply and we list them with the quote. Read the{' '}
        <Link
          href="/legal/refunds"
          className="font-semibold text-navy-600 underline underline-offset-2"
        >
          refund policy
        </Link>
        .
      </>
    ),
  },
  {
    q: 'Who sees my data?',
    a: (
      <>
        Other members see only a seat count, plus your first name and initial if you choose to share
        it. Your phone number is visible only to our operations team. You can withdraw consent or
        delete your account from your profile. See the{' '}
        <Link
          href="/legal/privacy"
          className="font-semibold text-navy-600 underline underline-offset-2"
        >
          privacy policy
        </Link>
        .
      </>
    ),
  },
  {
    q: 'Which airlines do you work with?',
    a: 'None yet. This is an MVP built for a university incubator demo. We have no airline partnership, and airline names appear only on quotes entered by our team.',
  },
];

export function Faq() {
  return (
    <section id="faq" aria-labelledby="faq-title" className="py-12 md:py-20 lg:py-28">
      <div className="container-page">
        <SectionHeading id="faq-title" eyebrow="FAQ" title="Straight answers." />
        <div className="mt-10 grid gap-x-10 md:grid-cols-2">
          {[FAQS.slice(0, 4), FAQS.slice(4)].map((col, i) => (
            <div
              key={i}
              className="divide-y divide-gray-200 border-y border-gray-200 md:border-b-0 md:first:border-b"
            >
              {col.map((f) => (
                <details key={f.q} className="group">
                  <summary className="flex min-h-14 cursor-pointer items-center justify-between gap-4 py-4 text-left text-base font-semibold text-navy-950 hover:text-navy-700">
                    {f.q}
                    <ChevronDown
                      aria-hidden
                      className="size-5 shrink-0 text-gray-500 transition-transform duration-[var(--ft-dur-base)] group-open:rotate-180"
                    />
                  </summary>
                  <div className="pb-5 text-sm leading-relaxed text-gray-700 md:text-base">
                    {f.a}
                  </div>
                </details>
              ))}
            </div>
          ))}
        </div>
      </div>
    </section>
  );
}
