import { ButtonLink } from '@/components/ui/button';
import { FillPhoto } from '@/components/ui/destination-photo';
import { photo, shortCredit } from '@/lib/images';

export const FINAL_CTA_PHOTO = '/images/festivals/chhath.jpg';

/** Closing band on a festival photo under a navy scrim. White button: the single orange CTA is in the hero. */
export function FinalCta() {
  const p = photo(FINAL_CTA_PHOTO);
  return (
    <section
      aria-labelledby="final-cta-title"
      className="surface-dark relative isolate overflow-hidden bg-navy-950"
    >
      {p ? <FillPhoto photo={p} sizes="100vw" className="-z-10" /> : null}
      <div aria-hidden className="absolute inset-0 -z-10 bg-navy-950/75" />
      <div className="container-page py-20 text-center md:py-28">
        <h2
          id="final-cta-title"
          className="mx-auto max-w-2xl text-h2 text-white md:text-[2.5rem] md:leading-[3rem]"
        >
          Your family is waiting. Your fare can wait for the group.
        </h2>
        <p className="mx-auto mt-4 max-w-xl text-lg text-navy-100">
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
            className="border border-white/40 bg-white/5 text-white backdrop-blur-sm hover:bg-white/15"
          >
            Browse groups
          </ButtonLink>
        </div>
      </div>
      {p ? (
        <p className="absolute right-3 bottom-2 max-w-[70%] truncate text-[0.6875rem] text-white/70">
          Photo: {shortCredit(p)}
        </p>
      ) : null}
    </section>
  );
}
