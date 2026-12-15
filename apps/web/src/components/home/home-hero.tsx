import { SearchCard } from '@/components/search/search-card';
import { FillPhoto } from '@/components/ui/destination-photo';
import { photo, shortCredit } from '@/lib/images';

/** The hero photo. Must be listed in src/content/image-credits.json (see /credits). */
export const HERO_PHOTO = '/images/hero/sky.jpg';

/**
 * A calm sky photo, faded to white on the left so dark text stays readable (above 4.5:1 on the
 * white end of the fade), with the search form as the first thing to act on.
 */
export function HomeHero() {
  const p = photo(HERO_PHOTO);
  return (
    <section aria-labelledby="hero-title" className="relative isolate overflow-hidden">
      {p ? <FillPhoto photo={p} sizes="100vw" priority className="-z-20" /> : null}
      <div
        aria-hidden
        className="absolute inset-0 -z-10 bg-gradient-to-b from-white/85 via-white/55 to-white md:bg-gradient-to-r md:from-white/95 md:via-white/70 md:to-white/0"
      />
      <div
        aria-hidden
        className="absolute inset-x-0 bottom-0 -z-10 h-40 bg-gradient-to-t from-white to-transparent"
      />
      <div className="container-page pt-16 pb-14 sm:pt-24 lg:pt-32 lg:pb-20">
        <div className="max-w-xl">
          <h1 id="hero-title" className="text-display text-gray-900">
            Fly home together.
          </h1>
          <p className="mt-4 max-w-md text-lg text-gray-600">
            See every flight on your route. Join people flying the same day and ask the airline for
            a group fare.
          </p>
        </div>
        <SearchCard className="mt-10" />
      </div>
      {p ? (
        <p className="absolute right-3 bottom-2 text-[11px] text-gray-400">
          Photo: {shortCredit(p)}
        </p>
      ) : null}
    </section>
  );
}
