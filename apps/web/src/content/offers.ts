/**
 * Offers the business actually runs (for example a fee waiver for early users). Add one only
 * after it is decided and you will honour it: each is shown on /offers exactly as written.
 * Leave the list empty and the section is not shown. Nothing here is invented by the site.
 */
export interface Offer {
  title: string;
  body: string;
  /** Shown as small print, e.g. "Until 31 March 2027. First 100 groups only." */
  terms: string;
  /** Optional link for the button. */
  href?: string;
  cta?: string;
}

export const OFFERS: readonly Offer[] = [];
