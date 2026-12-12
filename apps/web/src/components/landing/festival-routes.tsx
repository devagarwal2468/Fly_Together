import Link from 'next/link';
import { ArrowRight } from 'lucide-react';
import { FillPhoto } from '@/components/ui/destination-photo';
import { photo, shortCredit } from '@/lib/images';
import { SectionHeading } from './section-heading';

/** General calendar facts only: no fares, dates or demand claims that we cannot source. */
export const FESTIVALS = [
  {
    slug: 'diwali',
    name: 'Diwali',
    when: 'October or November',
    line: 'The festival of lights, when families across India gather at home.',
  },
  {
    slug: 'chhath',
    name: 'Chhath Puja',
    when: 'Six days after Diwali',
    line: 'Celebrated mainly in Bihar, Jharkhand and eastern Uttar Pradesh.',
  },
  {
    slug: 'durga-puja',
    name: 'Durga Puja',
    when: 'September or October',
    line: 'The biggest festival of Bengal, celebrated across Kolkata.',
  },
] as const;

/** Three tall photo tiles that set the scene; each leads to starting a group for that trip. */
export function FestivalRoutes() {
  return (
    <section aria-labelledby="festivals-title" className="py-12 md:py-20">
      <div className="container-page">
        <SectionHeading
          id="festivals-title"
          eyebrow="Made for India's festival rush"
          title="Travel home together."
        >
          The same weeks and the same routes, every year. Start a group for your festival trip and
          let others on your route join it.
        </SectionHeading>
        <ul className="-mx-4 mt-8 flex snap-x snap-mandatory gap-4 overflow-x-auto px-4 pb-2 [scrollbar-width:none] md:mx-0 md:grid md:grid-cols-3 md:gap-6 md:overflow-visible md:px-0">
          {FESTIVALS.map((f) => {
            const p = photo(`/images/festivals/${f.slug}.jpg`);
            return (
              <li key={f.slug} className="w-[80%] shrink-0 snap-start md:w-auto">
                <article className="group/fest surface-dark relative isolate flex aspect-[4/5] flex-col justify-end overflow-hidden rounded-2xl bg-navy-900 p-5 text-white shadow-md ring-1 ring-black/5 sm:p-6">
                  {p ? (
                    <FillPhoto
                      photo={p}
                      sizes="(min-width: 768px) 33vw, 80vw"
                      className="-z-10 transition-transform duration-[var(--ft-dur-slower)] ease-[var(--ease-out)] motion-safe:group-hover/fest:scale-[1.04]"
                    />
                  ) : (
                    <div
                      aria-hidden
                      className="absolute inset-0 -z-10 bg-gradient-to-br from-orange-600 via-navy-800 to-navy-950"
                    />
                  )}
                  <div
                    aria-hidden
                    className="absolute inset-0 -z-10 bg-gradient-to-t from-navy-950/95 via-navy-950/45 to-navy-950/0"
                  />
                  <p className="text-xs font-semibold tracking-[0.08em] text-orange-200 uppercase">
                    {f.when}
                  </p>
                  <h3 className="mt-1 font-display text-[1.75rem] leading-tight font-extrabold tracking-tight">
                    {f.name}
                  </h3>
                  <p className="mt-2 text-sm text-white/85">{f.line}</p>
                  <Link
                    href="/groups/new"
                    className="mt-4 inline-flex items-center gap-1.5 self-start rounded-full bg-white px-4 py-2 text-sm font-semibold text-navy-900 transition-colors after:absolute after:inset-0 after:rounded-2xl hover:bg-orange-50 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-white"
                  >
                    Start a group for {f.name}
                    <ArrowRight aria-hidden className="size-4" />
                  </Link>
                  {p ? (
                    <p className="absolute top-3 right-3 max-w-[85%] truncate text-[0.6875rem] text-white/75">
                      Photo: {shortCredit(p)}
                    </p>
                  ) : null}
                </article>
              </li>
            );
          })}
        </ul>
      </div>
    </section>
  );
}
