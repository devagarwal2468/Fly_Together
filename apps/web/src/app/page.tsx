import { Suspense } from 'react';
import { Faq } from '@/components/landing/faq';
import { FeaturedGroups, FeaturedGroupsSkeleton } from '@/components/landing/featured-groups';
import { FestivalRoutes } from '@/components/landing/festival-routes';
import { FinalCta } from '@/components/landing/final-cta';
import { Hero } from '@/components/landing/hero';
import { HowItWorks } from '@/components/landing/how-it-works';
import { SavingsCalculator } from '@/components/landing/savings-calculator';
import { SectionHeading } from '@/components/landing/section-heading';
import { Testimonials } from '@/components/landing/testimonials';
import { ButtonLink } from '@/components/ui/button';
import { Money } from '@/components/ui/money';
import { PLATFORM_FEE_PER_SEAT_PAISE } from '@/lib/savings';

export default function HomePage() {
  return (
    <>
      <Hero />
      <section aria-labelledby="live-title" className="pt-4 pb-12 md:pb-20">
        <div className="container-page">
          <SectionHeading
            id="live-title"
            eyebrow="Live"
            title="Groups forming now"
            action={
              <ButtonLink href="/search" variant="secondary" size="sm">
                Search all routes
              </ButtonLink>
            }
          >
            Real groups from our database, with seats joined and deadlines as recorded.
          </SectionHeading>
          <div className="mt-8">
            <Suspense fallback={<FeaturedGroupsSkeleton />}>
              <FeaturedGroups />
            </Suspense>
          </div>
        </div>
      </section>
      <div className="bg-navy-50/60">
        <FestivalRoutes />
      </div>
      <HowItWorks />
      <section aria-labelledby="calc-title" className="pb-12 md:pb-20 lg:pb-28">
        <div className="container-page">
          <SectionHeading
            id="calc-title"
            eyebrow="Savings calculator"
            title="Do the maths before you book."
          >
            Enter what you would pay alone and a group fare you think is possible. We add our{' '}
            <Money amount={PLATFORM_FEE_PER_SEAT_PAISE} size="inline" /> per-seat service fee and
            show the difference.
          </SectionHeading>
          <div className="mt-8">
            <SavingsCalculator />
          </div>
        </div>
      </section>
      <Testimonials />
      <Faq />
      <FinalCta />
    </>
  );
}
