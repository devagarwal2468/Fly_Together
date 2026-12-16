import type { Metadata } from 'next';
import { Plus, Search, Users } from 'lucide-react';
import { Suspense } from 'react';
import { FeaturedGroups, FeaturedGroupsSkeleton } from '@/components/landing/featured-groups';
import { ButtonLink } from '@/components/ui/button';

export const metadata: Metadata = {
  title: 'Groups forming now',
  description:
    'Travellers flying the same route on the same day. Join one, or start your own: 10 or more on one flight can ask the airline for a group fare.',
};

export default function GroupsPage() {
  return (
    <div className="container-page py-10 sm:py-14">
      <header className="flex flex-col gap-6 md:flex-row md:items-end md:justify-between">
        <div className="max-w-2xl">
          <p className="inline-flex items-center gap-1.5 rounded-full bg-sun-50 px-3 py-1 text-sm font-semibold text-sun-800 ring-1 ring-sun-100">
            <Users aria-hidden className="size-4" />
            Fly together
          </p>
          <h1 className="mt-4 text-h1 text-gray-900">Groups forming now</h1>
          <p className="mt-3 text-lg text-pretty text-gray-600">
            People flying the same route on the same day. When 10 or more are on one flight, we ask
            the airline for a group fare. Joining is free.
          </p>
        </div>
        <div className="flex flex-wrap gap-3">
          <ButtonLink
            href="/search"
            variant="secondary"
            icon={<Search aria-hidden className="size-5" />}
          >
            Find your route
          </ButtonLink>
          <ButtonLink
            href="/groups/new"
            variant="accent"
            icon={<Plus aria-hidden className="size-5" />}
          >
            Start a group
          </ButtonLink>
        </div>
      </header>
      <section aria-label="Groups" className="mt-10">
        <Suspense fallback={<FeaturedGroupsSkeleton />}>
          <FeaturedGroups layout="grid" limit={24} />
        </Suspense>
      </section>
    </div>
  );
}
