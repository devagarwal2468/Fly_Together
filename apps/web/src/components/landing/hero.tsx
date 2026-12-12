import { BadgeCheck, CircleSlash, Wallet } from 'lucide-react';
import { SearchCard } from '@/components/search/search-card';
import { RouteArcs } from './route-arcs';

const TRUST = [
  { icon: Wallet, text: 'No payment to join a group' },
  { icon: BadgeCheck, text: 'Prices are estimates until an airline quotes' },
  { icon: CircleSlash, text: 'Leave any time before you confirm' },
];

export function Hero() {
  return (
    <section aria-labelledby="hero-title" className="relative isolate overflow-hidden">
      <div
        aria-hidden
        className="bg-dot-grid absolute inset-x-0 top-0 -z-10 h-[70%] [mask-image:linear-gradient(to_bottom,black,transparent)]"
      />
      <div
        aria-hidden
        className="absolute inset-x-0 bottom-0 -z-10 h-[38%] bg-navy-50 lg:h-[34%]"
      />
      <div className="container-page pt-10 pb-12 sm:pt-14 lg:pt-20 lg:pb-20">
        <div className="grid items-center gap-8 lg:grid-cols-[1.25fr_1fr]">
          <div className="max-w-[40rem]">
            <p className="text-xs font-semibold tracking-[0.08em] text-orange-700 uppercase">
              Group fares for festival travel
            </p>
            <h1 id="hero-title" className="mt-4 text-display text-navy-950">
              Go Home for the Festivals.
              <br />
              <span className="text-navy-700">Not Broke.</span>
            </h1>
            <p className="mt-5 max-w-[34rem] text-lg text-gray-600">
              Join travellers flying your route on your date. When the group is big enough, we ask
              airlines for a group fare, and you decide only after you see the real quote.
            </p>
          </div>
          <div className="relative hidden lg:block">
            <RouteArcs className="h-auto w-full max-w-[30rem]" />
          </div>
        </div>
        <div className="mt-8 lg:mt-10">
          <SearchCard />
        </div>
        <ul className="mt-6 flex flex-col gap-2.5 text-sm text-gray-700 sm:flex-row sm:flex-wrap sm:gap-x-6">
          {TRUST.map(({ icon: Icon, text }) => (
            <li key={text} className="flex items-center gap-2">
              <Icon aria-hidden className="size-4 shrink-0 text-navy-600" />
              {text}
            </li>
          ))}
        </ul>
      </div>
    </section>
  );
}
