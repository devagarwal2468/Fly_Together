'use client';

import * as Popover from '@radix-ui/react-popover';
import { BadgeCheck, Info } from 'lucide-react';
import Link from 'next/link';
import { formatDeadline, formatTravelDate } from '@/lib/format';

/**
 * "Estimate" badge (design spec §3.8). Opens a popover that states the basis and date of the
 * estimate and that airlines set the final fare. Never claims more than the data says.
 */
export function EstimateBadge({ basis, observedAt }: { basis: string | null; observedAt: string | null }) {
  return (
    <Popover.Root>
      <Popover.Trigger
        className="inline-flex min-h-6 items-center gap-1 rounded-sm border border-navy-200 bg-navy-50 px-1.5 text-xs font-semibold text-navy-700 hover:border-navy-300 hover:bg-navy-100"
        aria-label="Estimate: how this fare was estimated"
      >
        Estimate
        <Info aria-hidden className="size-3.5" />
      </Popover.Trigger>
      <Popover.Portal>
        <Popover.Content
          side="top"
          align="start"
          sideOffset={6}
          collisionPadding={12}
          className="z-40 w-72 rounded-lg border border-gray-200 bg-white p-4 text-sm text-gray-700 shadow-lg motion-safe:animate-rise-in"
        >
          <p className="font-semibold text-navy-950">How this is estimated</p>
          <p className="mt-1.5">
            {basis ? basis : 'The basis for this estimate has not been recorded yet.'}
            {observedAt ? (
              <>
                {' '}
                Checked <span className="whitespace-nowrap">{formatTravelDate(observedAt.slice(0, 10))}</span>.
              </>
            ) : null}
          </p>
          <p className="mt-2 text-gray-600">
            Airlines set the final group fare. It can be higher or lower than this estimate.
          </p>
          <Link
            href="/how-it-works#fares"
            className="mt-2 inline-block font-semibold text-navy-600 underline underline-offset-2"
          >
            How fares work
          </Link>
          <Popover.Arrow className="fill-white" />
        </Popover.Content>
      </Popover.Portal>
    </Popover.Root>
  );
}

/** "Airline quote · valid till Thu, 15 Oct, 14:00 IST" */
export function QuoteBadge({ validUntil }: { validUntil: string }) {
  return (
    <span className="inline-flex items-center gap-1 rounded-sm border border-success-200 bg-success-50 px-1.5 py-0.5 text-xs font-semibold text-success-700">
      <BadgeCheck aria-hidden className="size-3.5" />
      Airline quote · valid till {formatDeadline(validUntil)}
    </span>
  );
}
