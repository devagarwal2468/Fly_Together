import { FlaskConical } from 'lucide-react';
import { Badge } from '@/components/ui/badge';
import { SectionHeading } from './section-heading';

/** Invented first names, no photos, every card labelled. Replace only with real, consented stories. */
const STORIES = [
  {
    name: 'Ritika',
    route: 'BLR → PAT',
    quote:
      'I liked that I could see how many people had joined and what the airline actually quoted before deciding anything.',
  },
  {
    name: 'Arjun',
    route: 'BOM → LKO',
    quote:
      'Booking for my parents and me, the per-person breakdown with every fee listed made it easy to compare.',
  },
  {
    name: 'Meena',
    route: 'DEL → CCU',
    quote:
      'The status steps told me exactly what was happening and what I had to do next. No surprises.',
  },
];

export function Testimonials() {
  return (
    <section aria-labelledby="stories-title" className="bg-gray-50 py-12 md:py-20 lg:py-28">
      <div className="container-page">
        <div className="mb-8 flex items-start gap-2.5 rounded-lg border border-warning-200 bg-warning-50 px-4 py-3 text-sm font-semibold text-warning-800">
          <FlaskConical aria-hidden className="mt-0.5 size-4 shrink-0" />
          Demo content: sample stories written for this prototype, not real customers.
        </div>
        <SectionHeading
          id="stories-title"
          eyebrow="What we are designing for"
          title="Stories we want to make true."
        />
        <ul className="mt-10 grid gap-4 md:grid-cols-3 md:gap-6">
          {STORIES.map((s) => (
            <li key={s.name}>
              <figure className="flex h-full flex-col rounded-xl border border-gray-200 bg-white p-6 shadow-xs">
                <Badge tone="warning" className="self-start">
                  Demo testimonial
                </Badge>
                <blockquote className="mt-4 flex-1 text-base leading-relaxed text-navy-900">
                  &ldquo;{s.quote}&rdquo;
                </blockquote>
                <figcaption className="mt-6 flex items-center gap-3">
                  <span
                    aria-hidden
                    className="grid size-10 place-items-center rounded-full bg-navy-100 font-display text-sm font-bold text-navy-800"
                  >
                    {s.name[0]}
                  </span>
                  <span className="text-sm">
                    <span className="block font-semibold text-navy-950">{s.name}</span>
                    <span className="block text-gray-600">{s.route} · sample persona</span>
                  </span>
                </figcaption>
              </figure>
            </li>
          ))}
        </ul>
      </div>
    </section>
  );
}
