import { io } from 'next/cache';
import { Suspense } from 'react';
import { ExploreStates, type StateTile } from '@/components/home/explore-states';
import { FestivalBanner } from '@/components/home/festival-banner';
import { FormingNow } from '@/components/home/forming-now';
import { HomeHero } from '@/components/home/home-hero';
import { PopularRoutes } from '@/components/home/popular-routes';
import { Steps } from '@/components/home/steps';
import { WaysToSave } from '@/components/home/ways-to-save';
import { cityShortName } from '@/lib/cities';
import { moneyText } from '@/lib/format';
import { getDeals } from '@/lib/server/api/flights';
import { cityPhoto } from '@/lib/images';

/** States with a licensed photo of a city in them; the line names cities people fly to. */
const STATES: StateTile[] = [
  {
    area: 'IN-KL',
    name: 'Kerala',
    line: 'Thiruvananthapuram, Kochi, Kozhikode',
    photo: cityPhoto('TRV'),
  },
  { area: 'IN-GA', name: 'Goa', line: 'Dabolim and Mopa', photo: cityPhoto('GOI') },
  { area: 'IN-JK', name: 'Jammu and Kashmir', line: 'Jammu, Srinagar', photo: cityPhoto('IXJ') },
  { area: 'IN-RJ', name: 'Rajasthan', line: 'Jaipur, Udaipur, Jodhpur', photo: cityPhoto('JAI') },
  { area: 'IN-UT', name: 'Uttarakhand', line: 'Dehradun, Pantnagar', photo: cityPhoto('DED') },
  {
    area: 'IN-OR',
    name: 'Odisha',
    line: 'Bhubaneswar, Jharsuguda, Jeypore',
    photo: cityPhoto('BBI'),
  },
  {
    area: 'IN-UP',
    name: 'Uttar Pradesh',
    line: 'Lucknow, Varanasi, Ayodhya',
    photo: cityPhoto('LKO'),
  },
  { area: 'IN-BR', name: 'Bihar', line: 'Gaya, Patna, Darbhanga', photo: cityPhoto('GAY') },
];

async function Live() {
  await io(); // live counts, prices and dates: never part of the static shell
  const res = await getDeals();
  const deals = res.ok ? res.data.deals : [];
  const low = deals.find((d) => d.level === 'low');
  const lowRoute = low
    ? `${cityShortName(low.from[0]!)} → ${cityShortName(low.to[0]!)} from ${moneyText(low.lowest * 100, { round: true })}`
    : null;
  return (
    <>
      <FormingNow />
      <div className="mt-16 sm:mt-20">
        <WaysToSave lowRoute={lowRoute} />
      </div>
      <div className="mt-16 sm:mt-20">
        <ExploreStates tiles={STATES} />
      </div>
      <div className="mt-16 sm:mt-20">
        <PopularRoutes deals={deals} />
      </div>
    </>
  );
}

export default function HomePage() {
  return (
    <>
      <HomeHero />
      <Suspense fallback={<div className="container-page h-[60rem]" aria-busy="true" />}>
        <Live />
      </Suspense>
      <div className="mt-16 sm:mt-24">
        <FestivalBanner />
      </div>
      <div className="mt-16 sm:mt-24">
        <Steps />
      </div>
    </>
  );
}
