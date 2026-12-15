import { io } from 'next/cache';
import { Suspense } from 'react';
import { FormingNow } from '@/components/home/forming-now';
import { HomeHero } from '@/components/home/home-hero';
import { PopularRoutes } from '@/components/home/popular-routes';
import { Steps } from '@/components/home/steps';

async function Live() {
  await io(); // live counts and dates: never part of the static shell
  return (
    <>
      <FormingNow />
      <div className="mt-16 sm:mt-20">
        <PopularRoutes />
      </div>
    </>
  );
}

export default function HomePage() {
  return (
    <div className="pb-20 sm:pb-28">
      <HomeHero />
      <Suspense fallback={<div className="container-page h-96" aria-busy="true" />}>
        <Live />
      </Suspense>
      <div className="mt-16 sm:mt-24">
        <Steps />
      </div>
    </div>
  );
}
