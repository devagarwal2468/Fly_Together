import { BadgeCheck, Globe2, IndianRupee } from 'lucide-react';
import { SearchCard } from '@/components/search/search-card';
import { FillPhoto } from '@/components/ui/destination-photo';
import { photo, shortCredit } from '@/lib/images';

/** The hero photo. Must be listed in src/content/image-credits.json (see /credits). */
export const HERO_PHOTO = '/images/hero/sky.jpg';

const POINTS = [
  { icon: Globe2, text: 'Every Indian airport, 4,000+ worldwide' },
  { icon: IndianRupee, text: 'Live prices from Google Flights' },
  { icon: BadgeCheck, text: 'Free to start or join a group' },
];

/**
 * A calm sky photo, faded to white on the left so dark text stays readable, with the search
 * form as the first thing to act on.
 */
export function HomeHero() {
  const p = photo(HERO_PHOTO);
  return (
    <section aria-labelledby="hero-title" className="relative isolate overflow-hidden">
      {p ? <FillPhoto photo={p} sizes="100vw" priority className="-z-20" /> : null}
      <div
        aria-hidden
        className="absolute inset-0 -z-10 bg-gradient-to-b from-white/90 via-white/60 to-white md:bg-gradient-to-r md:from-white md:via-white/75 md:to-white/0"
      />
      <div
        aria-hidden
        className="absolute inset-x-0 bottom-0 -z-10 h-48 bg-gradient-to-t from-white to-transparent"
      />
      <div className="container-page pt-14 pb-12 sm:pt-20 lg:pt-24 lg:pb-16">
        <div className="max-w-2xl">
          <p className="inline-flex items-center gap-2 rounded-full border border-sun-200 bg-white/80 px-3 py-1 text-xs font-medium text-sun-800 backdrop-blur-sm">
            <span aria-hidden className="size-1.5 rounded-full bg-sun-500" />
            New: explore by state, country or anywhere
          </p>
          <h1 id="hero-title" className="mt-5 text-display text-gray-900">
            Fly home together.
          </h1>
          <p className="mt-4 max-w-xl text-lg text-pretty text-gray-600">
            See every scheduled flight on your route, with today&apos;s price where available. Fly
            with others on the same day and ask the airline for a group fare.
          </p>
        </div>
        <SearchCard className="mt-9" />
        <ul className="mt-5 flex flex-wrap gap-x-7 gap-y-2 text-sm text-gray-600">
          {POINTS.map(({ icon: Icon, text }) => (
            <li key={text} className="flex items-center gap-2">
              <Icon aria-hidden className="size-4 text-blue-600" />
              {text}
            </li>
          ))}
        </ul>
      </div>
      {p ? (
        <p className="absolute right-3 bottom-2 text-xs text-gray-400">Photo: {shortCredit(p)}</p>
      ) : null}
    </section>
  );
}
