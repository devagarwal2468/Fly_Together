import Link from 'next/link';
import { Wordmark } from '@/components/brand/wordmark';

const COLUMNS = [
  {
    title: 'Product',
    links: [
      { href: '/search', label: 'Find a group' },
      { href: '/groups/new', label: 'Start a group' },
      { href: '/how-it-works', label: 'How it works' },
    ],
  },
  {
    title: 'Help',
    links: [
      { href: '/#faq', label: 'FAQ' },
      { href: '/contact', label: 'Contact' },
      { href: '/grievance', label: 'Grievance redressal' },
    ],
  },
  {
    title: 'Legal',
    links: [
      { href: '/legal/terms', label: 'Terms of use' },
      { href: '/legal/privacy', label: 'Privacy policy' },
      { href: '/legal/refunds', label: 'Refunds & cancellations' },
      { href: '/credits', label: 'Photo credits' },
    ],
  },
];

export function SiteFooter() {
  return (
    <footer className="surface-dark bg-navy-950 pb-[calc(var(--ft-bottom-nav-h)+env(safe-area-inset-bottom))] md:pb-0">
      <div className="container-page py-12 md:py-16">
        <div className="grid gap-10 md:grid-cols-[1.4fr_repeat(3,1fr)]">
          <div className="max-w-xs space-y-4">
            <Wordmark inverted />
            <p className="font-display text-lg font-semibold text-white">
              Together We Fly. Together We Save.
            </p>
            <p className="text-sm text-navy-200">
              A student incubation project. Group fares for festival travel across India, shown
              honestly.
            </p>
          </div>
          {COLUMNS.map((col) => (
            <nav key={col.title} aria-label={col.title}>
              <h2 className="font-sans text-xs font-semibold tracking-[0.08em] text-navy-300 uppercase">
                {col.title}
              </h2>
              <ul className="mt-4 space-y-1">
                {col.links.map((l) => (
                  <li key={l.href}>
                    <Link
                      href={l.href}
                      className="inline-flex min-h-10 items-center text-sm text-navy-200 hover:text-white md:min-h-8"
                    >
                      {l.label}
                    </Link>
                  </li>
                ))}
              </ul>
            </nav>
          ))}
        </div>
        <div className="mt-12 space-y-3 border-t border-navy-800 pt-6 text-xs leading-relaxed text-navy-300">
          <p>
            Fares shown are estimates until an airline quote is received. Group fares are set by
            airlines and can be higher or lower than individual fares. This MVP does not take
            payments or issue tickets.
          </p>
          <p>© 2026 FlyTogether India · MVP demo, not a registered travel agency.</p>
        </div>
      </div>
    </footer>
  );
}
