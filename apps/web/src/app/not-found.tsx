import { Compass } from 'lucide-react';
import type { Metadata } from 'next';
import { ButtonLink } from '@/components/ui/button';

export const metadata: Metadata = { title: 'Page not found' };

export default function NotFound() {
  return (
    <div className="container-page py-16 md:py-24">
      <div className="max-w-[36rem]">
        <span className="grid size-12 place-items-center rounded-xl bg-navy-50 text-navy-600 ring-1 ring-navy-100">
          <Compass aria-hidden className="size-6" />
        </span>
        <p className="mt-6 text-xs font-semibold tracking-[0.08em] text-orange-700 uppercase">
          Error 404
        </p>
        <h1 className="mt-2 text-h1">We couldn’t find that page.</h1>
        <p className="mt-4 text-lg text-gray-600">
          The link may be old, or the group may no longer be visible to you. Groups you joined are
          always on your dashboard.
        </p>
        <div className="mt-8 flex flex-wrap gap-3">
          <ButtonLink href="/" variant="primary">
            Go to the home page
          </ButtonLink>
          <ButtonLink href="/search" variant="secondary">
            Find a group
          </ButtonLink>
        </div>
      </div>
    </div>
  );
}
