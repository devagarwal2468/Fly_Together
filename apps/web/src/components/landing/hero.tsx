import { SearchCard } from '@/components/search/search-card';
import { FillPhoto } from '@/components/ui/destination-photo';
import { photo, shortCredit } from '@/lib/images';
import { TrustPoints } from './trust-points';

/** The hero photo. Must be listed in src/content/image-credits.json (see /credits). */
export const HERO_PHOTO = '/images/hero/wing-dawn.jpg';

/**
 * Full-bleed photo with the promise on the left and the search card floating over its lower edge
 * (the pattern travel sites use so search is the first thing to act on). Text sits on a navy
 * scrim that keeps white type above 4.5:1 whatever the photo does.
 */
export function Hero() {
  const p = photo(HERO_PHOTO);
  return (
    <section aria-labelledby="hero-title" className="relative isolate">
      <div className="relative overflow-hidden bg-navy-950">
        {p ? <FillPhoto photo={p} sizes="100vw" priority className="opacity-95" /> : null}
        <div
          aria-hidden
          className="absolute inset-0 bg-gradient-to-r from-navy-950/90 via-navy-950/60 to-navy-950/10"
        />
        <div
          aria-hidden
          className="absolute inset-x-0 bottom-0 h-1/2 bg-gradient-to-t from-navy-950/70 to-transparent"
        />
        <div className="relative container-page pt-14 pb-24 sm:pt-20 sm:pb-28 lg:pt-28 lg:pb-32">
          <div className="max-w-[40rem]">
            <p className="inline-flex items-center gap-2 rounded-full bg-white/10 px-3 py-1 text-xs font-semibold tracking-[0.08em] text-orange-200 uppercase ring-1 ring-white/20 backdrop-blur-sm">
              Group fares for festival travel
            </p>
            <h1 id="hero-title" className="mt-5 text-display text-white">
              Go Home for the Festivals.
              <br />
              <span className="text-orange-300">Not Broke.</span>
            </h1>
            <p className="mt-5 max-w-[34rem] text-lg text-navy-100">
              Join travellers flying your route on your date. When the group is big enough, we ask
              airlines for a group fare, and you decide only after you see the real quote.
            </p>
          </div>
        </div>
        {p ? (
          <p className="absolute right-3 bottom-16 sm:bottom-[4.5rem] max-w-[60%] truncate text-[0.6875rem] text-white/70">
            Photo: {shortCredit(p)}
          </p>
        ) : null}
      </div>
      <div className="relative z-10 container-page -mt-12 pb-12 lg:-mt-14 lg:pb-16">
        <SearchCard />
        <TrustPoints className="mt-6 flex flex-col gap-2.5 sm:flex-row sm:flex-wrap sm:gap-x-6" />
      </div>
    </section>
  );
}
