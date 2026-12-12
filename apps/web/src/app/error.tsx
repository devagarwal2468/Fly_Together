'use client';

import { TriangleAlert } from 'lucide-react';
import { useEffect } from 'react';
import { Button, ButtonLink } from '@/components/ui/button';

/**
 * Segment error boundary: says what happened and what to do, with a retry and a reference id.
 * Server errors arrive with a generic message and a digest that matches server logs.
 */
export default function ErrorPage({ error, retry }: { error: unknown; retry: () => void }) {
  const digest = error instanceof Error ? (error as Error & { digest?: string }).digest : undefined;
  useEffect(() => {
    console.error(error);
  }, [error]);
  return (
    <div className="container-page py-16 md:py-24">
      <div role="alert" className="max-w-[36rem]">
        <span className="grid size-12 place-items-center rounded-xl bg-danger-50 text-danger-600 ring-1 ring-danger-100">
          <TriangleAlert aria-hidden className="size-6" />
        </span>
        <h1 className="mt-6 text-h1">Something went wrong on this page.</h1>
        <p className="mt-4 text-lg text-gray-600">
          It is probably temporary. Nothing you saved has been lost. Try again, and if it keeps
          happening, come back in a few minutes.
        </p>
        <div className="mt-8 flex flex-wrap gap-3">
          <Button variant="primary" onClick={() => retry()}>
            Try again
          </Button>
          <ButtonLink href="/" variant="secondary">
            Go to the home page
          </ButtonLink>
        </div>
        {digest ? <p className="mt-6 text-sm text-gray-600">Reference: {digest}</p> : null}
      </div>
    </div>
  );
}
