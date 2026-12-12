import { Bell, LayoutDashboard, Scale } from 'lucide-react';
import type { Metadata } from 'next';
import Link from 'next/link';
import { PageHeader } from '@/components/content/page-header';

export const metadata: Metadata = {
  title: 'Contact',
  description: 'How to get help with the FlyTogether India MVP demo.',
};

const OPTIONS = [
  {
    icon: LayoutDashboard,
    title: 'Your groups and bookings',
    body: 'Status, quotes, deadlines and next steps for every group you joined are on your dashboard.',
    href: '/dashboard',
    cta: 'Open dashboard',
  },
  {
    icon: Bell,
    title: 'Updates about your group',
    body: 'When a group reaches its minimum or a quote arrives, you get an in-app notification.',
    href: '/dashboard/notifications',
    cta: 'See notifications',
  },
  {
    icon: Scale,
    title: 'Complaints',
    body: 'How complaints will be acknowledged and resolved, and who will handle them.',
    href: '/grievance',
    cta: 'Grievance redressal',
  },
];

export default function ContactPage() {
  return (
    <>
      <PageHeader
        eyebrow="Help"
        title="Contact"
        lead="FlyTogether India is an MVP built for a university incubator demo. There is no public support line, email inbox or office yet, so we don’t list any."
      />
      <div className="container-page py-10 md:py-14">
        <ul className="grid gap-4 md:grid-cols-3">
          {OPTIONS.map(({ icon: Icon, title, body, href, cta }) => (
            <li
              key={href}
              className="flex flex-col rounded-xl border border-gray-200 bg-white p-6 shadow-xs"
            >
              <span className="grid size-10 place-items-center rounded-lg bg-navy-50 text-navy-700 ring-1 ring-navy-100">
                <Icon aria-hidden className="size-5" />
              </span>
              <h2 className="mt-4 text-h4">{title}</h2>
              <p className="mt-1.5 flex-1 text-sm leading-relaxed text-gray-600">{body}</p>
              <Link
                href={href}
                className="mt-4 inline-flex min-h-11 items-center text-sm font-semibold text-navy-600 underline underline-offset-2 hover:text-navy-800"
              >
                {cta}
              </Link>
            </li>
          ))}
        </ul>
        <p className="mt-8 max-w-[42rem] text-sm text-gray-600">
          Dashboard and notifications need you to be signed in. Contact details will be published on
          this page before launch.
        </p>
      </div>
    </>
  );
}
