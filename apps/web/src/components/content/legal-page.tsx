import type { ReactNode } from 'react';
import { PageHeader } from './page-header';
import { Prose } from './prose';

export interface LegalSection {
  id: string;
  title: string;
  body: ReactNode;
}

export const LAST_UPDATED = '12 December 2026';

/**
 * Shared layout for legal and policy pages: header, an in-page table of contents (sticky on
 * desktop, a compact list on mobile) and the sections as prose.
 */
export function LegalPage({
  eyebrow,
  title,
  lead,
  intro,
  sections,
}: {
  eyebrow: string;
  title: string;
  lead?: ReactNode;
  intro?: ReactNode;
  sections: LegalSection[];
}) {
  return (
    <>
      <PageHeader eyebrow={eyebrow} title={title} lead={lead} updated={LAST_UPDATED} />
      <div className="container-page py-10 md:py-14">
        <div className="grid gap-10 lg:grid-cols-[14rem_minmax(0,1fr)] lg:gap-16">
          <nav aria-label="On this page" className="lg:sticky lg:top-24 lg:self-start">
            <p className="text-xs font-semibold tracking-[0.08em] text-gray-600 uppercase">
              On this page
            </p>
            <ol className="mt-3 space-y-0.5 border-l border-gray-200 text-sm">
              {sections.map((s) => (
                <li key={s.id}>
                  <a
                    href={`#${s.id}`}
                    className="-ml-px flex min-h-9 items-center border-l-2 border-transparent pl-3 text-gray-700 hover:border-navy-300 hover:text-navy-900"
                  >
                    {s.title}
                  </a>
                </li>
              ))}
            </ol>
          </nav>
          <Prose>
            {intro}
            {sections.map((s) => (
              <section key={s.id} aria-labelledby={s.id}>
                <h2 id={s.id}>{s.title}</h2>
                {s.body}
              </section>
            ))}
          </Prose>
        </div>
      </div>
    </>
  );
}
