import { ButtonLink } from '@/components/ui/button';

/** Centred closing band on navy-950. White button: the page's single orange CTA lives in the hero. */
export function FinalCta() {
  return (
    <section aria-labelledby="final-cta-title" className="surface-dark bg-navy-950">
      <div className="container-page py-16 text-center md:py-20">
        <h2
          id="final-cta-title"
          className="mx-auto max-w-2xl text-h2 text-white md:text-[2.25rem] md:leading-[2.75rem]"
        >
          Your family is waiting. Your fare can wait for the group.
        </h2>
        <p className="mx-auto mt-4 max-w-xl text-navy-200">
          Start a group for your route in about a minute. It is free, and you decide only after you
          see a real quote.
        </p>
        <div className="mt-8 flex flex-col justify-center gap-3 sm:flex-row">
          <ButtonLink href="/groups/new" variant="inverse" size="lg">
            Start a group
          </ButtonLink>
          <ButtonLink
            href="/search"
            size="lg"
            className="border border-navy-700 bg-transparent text-white hover:bg-navy-900"
          >
            Browse groups
          </ButtonLink>
        </div>
      </div>
    </section>
  );
}
