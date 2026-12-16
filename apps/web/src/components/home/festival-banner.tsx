import { ArrowRight } from 'lucide-react';
import Link from 'next/link';
import { FillPhoto } from '@/components/ui/destination-photo';
import { photo, shortCredit } from '@/lib/images';

const PHOTOS = [
  '/images/festivals/diwali.jpg',
  '/images/festivals/chhath.jpg',
  '/images/festivals/durga-puja.jpg',
];

/** A warm band for the trips people plan around: festivals. Photos are credited under it. */
export function FestivalBanner() {
  const [diwali, chhath, durga] = PHOTOS.map(photo);
  return (
    <section aria-labelledby="festival-title" className="container-page">
      <div className="grid overflow-hidden rounded-3xl bg-navy-950 lg:grid-cols-[1.05fr_1fr]">
        <div className="relative px-7 py-10 sm:px-10 sm:py-12 lg:py-14">
          <div
            aria-hidden
            className="absolute inset-0 bg-[radial-gradient(120%_90%_at_0%_100%,rgb(249_115_22/0.28),transparent_60%)]"
          />
          <div className="relative">
            <p className="text-sm font-medium text-sun-300">Festival season</p>
            <h2 id="festival-title" className="mt-3 text-h2 text-white sm:text-h1">
              Going home for Diwali, Chhath or Durga Puja?
            </h2>
            <p className="mt-4 max-w-md text-base text-navy-200">
              Plan early. Start a group for your route and date, and others from your city can join
              it.
            </p>
            <div className="mt-8 flex flex-wrap gap-3">
              <Link
                href="/groups/new"
                className="inline-flex h-12 items-center gap-2 rounded-xl bg-sun-500 px-5 text-base font-semibold text-white shadow-sm transition-colors hover:bg-sun-600"
              >
                Start a festival group
                <ArrowRight aria-hidden className="size-4" />
              </Link>
              <Link
                href="/search"
                className="inline-flex h-12 items-center rounded-xl px-5 text-base font-semibold text-white ring-1 ring-white/25 transition-colors hover:bg-white/10"
              >
                See groups forming
              </Link>
            </div>
          </div>
        </div>
        <div className="grid min-h-72 grid-cols-2 grid-rows-2 gap-1 p-1 lg:min-h-0">
          {diwali ? (
            <div className="relative row-span-2 overflow-hidden rounded-l-2xl lg:rounded-l-none">
              <FillPhoto photo={diwali} sizes="(min-width: 1024px) 25vw, 50vw" />
            </div>
          ) : null}
          {chhath ? (
            <div className="relative overflow-hidden rounded-tr-2xl">
              <FillPhoto photo={chhath} sizes="(min-width: 1024px) 25vw, 50vw" />
            </div>
          ) : null}
          {durga ? (
            <div className="relative overflow-hidden rounded-br-2xl">
              <FillPhoto photo={durga} sizes="(min-width: 1024px) 25vw, 50vw" />
            </div>
          ) : null}
        </div>
      </div>
      <p className="mt-2 text-right text-xs text-gray-400">
        Photos:{' '}
        {[diwali, chhath, durga]
          .filter((x) => x !== null)
          .map((x) => shortCredit(x!))
          .join(' · ')}
      </p>
    </section>
  );
}
