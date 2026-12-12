import { ClipboardList, MessageSquareText, UserRoundSearch } from 'lucide-react';
import type { Metadata } from 'next';
import Link from 'next/link';
import { LAST_UPDATED } from '@/components/content/legal-page';
import { PageHeader } from '@/components/content/page-header';
import { Callout, Prose } from '@/components/content/prose';

export const metadata: Metadata = {
  title: 'Grievance redressal',
  description:
    'How complaints about FlyTogether India will be acknowledged and resolved, and who handles them.',
};

const STEPS = [
  {
    icon: MessageSquareText,
    title: 'You raise a complaint',
    body: 'Describe the problem and the group or booking it concerns.',
  },
  {
    icon: ClipboardList,
    title: 'We acknowledge it',
    body: 'Intended target: within 48 hours, with a complaint reference number and a copy of what you told us.',
  },
  {
    icon: UserRoundSearch,
    title: 'We resolve it',
    body: 'Intended target: within one month of receiving the complaint, with a written outcome.',
  },
];

export default function GrievancePage() {
  return (
    <>
      <PageHeader
        eyebrow="Help"
        title="Grievance redressal"
        lead="If something went wrong with a group, a quote, your data or the way you were treated, this is how it will be handled."
        updated={LAST_UPDATED}
      />
      <div className="container-page py-10 md:py-14">
        <section
          aria-labelledby="officer-title"
          className="max-w-[42rem] rounded-xl border border-gray-200 bg-white p-6 shadow-sm"
        >
          <h2 id="officer-title" className="text-h4">
            Grievance officer
          </h2>
          <dl className="mt-4 grid gap-4 text-sm sm:grid-cols-2">
            <div>
              <dt className="text-gray-600">Name</dt>
              <dd className="mt-0.5 font-semibold text-navy-950">To be appointed before launch</dd>
            </div>
            <div>
              <dt className="text-gray-600">Contact</dt>
              <dd className="mt-0.5 font-semibold text-navy-950">Published here once appointed</dd>
            </div>
          </dl>
          <p className="mt-4 text-sm text-gray-600">
            India’s Consumer Protection (E-Commerce) Rules expect a named grievance officer. This
            MVP has not appointed one yet, and we will not list a name or address until someone is
            formally appointed.
          </p>
        </section>

        <section aria-labelledby="process-title" className="mt-12">
          <h2 id="process-title" className="text-h3">
            How a complaint will be handled
          </h2>
          <ol className="mt-6 grid gap-4 md:grid-cols-3">
            {STEPS.map(({ icon: Icon, title, body }, i) => (
              <li key={title} className="rounded-xl border border-gray-200 bg-white p-6">
                <div className="flex items-center gap-3">
                  <span className="grid size-10 place-items-center rounded-lg bg-navy-50 text-navy-700 ring-1 ring-navy-100">
                    <Icon aria-hidden className="size-5" />
                  </span>
                  <span className="text-xs font-semibold tracking-wide text-gray-600">
                    Step {i + 1}
                  </span>
                </div>
                <h3 className="mt-4 text-h4">{title}</h3>
                <p className="mt-1.5 text-sm leading-relaxed text-gray-600">{body}</p>
              </li>
            ))}
          </ol>
        </section>

        <Prose className="mt-12">
          <h2>Raising a complaint today</h2>
          <p>
            This is a demo, and no complaint channel is staffed yet. If you are testing the MVP, see{' '}
            <Link href="/contact">contact</Link> for what is available. Nothing you do in this demo
            involves real money or real tickets.
          </p>
          <Callout title="Targets, not yet commitments">
            <p>
              The 48-hour acknowledgement and one-month resolution times above are the targets we
              intend to publish at launch. They are not yet operating commitments.
            </p>
          </Callout>
        </Prose>
      </div>
    </>
  );
}
