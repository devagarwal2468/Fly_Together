import { Plus } from 'lucide-react';
import { ButtonLink } from '@/components/ui/button';
import { TrustPoints } from '@/components/landing/trust-points';

/**
 * Beside the results on wide screens, below them on phones: the way out when no group fits
 * (start one for the same route) and the same promises the home page makes. Secondary button,
 * because the page's one accent action belongs to joining a group.
 */
export function SearchAside({ route, startHref }: { route: string; startHref: string }) {
  return (
    <aside
      aria-labelledby="search-aside-title"
      className="rounded-2xl border border-gray-200 bg-navy-50/60 p-5 lg:sticky lg:top-24"
    >
      <h2 id="search-aside-title" className="text-base font-semibold text-navy-950">
        Not your date?
      </h2>
      <p className="mt-1 text-sm text-gray-700">
        Start a group for {route} and other travellers can find and join it. It&apos;s free.
      </p>
      <ButtonLink
        href={startHref}
        variant="secondary"
        block
        className="mt-4"
        icon={<Plus aria-hidden className="size-5" />}
      >
        Start a group for this route
      </ButtonLink>
      <TrustPoints className="mt-5 flex flex-col gap-2.5 border-t border-gray-200 pt-4" />
    </aside>
  );
}
