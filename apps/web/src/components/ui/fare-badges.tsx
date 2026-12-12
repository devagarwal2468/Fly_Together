'use client';

import { BadgeCheck, Info } from 'lucide-react';
import Link from 'next/link';
import { useEffect, useId, useRef, useState, type ToggleEvent } from 'react';
import { autoPlace } from '@/lib/anchored';
import { formatDeadline, formatTravelDate } from '@/lib/format';

/**
 * "Estimate" badge (design spec §3.8). Opens a native popover (`popover="auto"`: light dismiss,
 * Escape, focus return and Tab order handled by the browser) that states the basis and date of
 * the estimate and that airlines set the final fare. Never claims more than the data says.
 * Elements are spans because Money can sit inside a paragraph.
 */
export function EstimateBadge({
  basis,
  observedAt,
}: {
  basis: string | null;
  observedAt: string | null;
}) {
  const id = useId();
  const popId = `${id}-pop`;
  const buttonRef = useRef<HTMLButtonElement>(null);
  const stop = useRef<(() => void) | null>(null);
  const [open, setOpen] = useState(false);
  useEffect(() => () => stop.current?.(), []);

  const onBeforeToggle = (e: ToggleEvent<HTMLSpanElement>) => {
    const opening = e.newState === 'open';
    setOpen(opening);
    stop.current?.();
    stop.current =
      opening && buttonRef.current
        ? autoPlace(buttonRef.current, e.currentTarget, { side: 'top', align: 'start', offset: 6 })
        : null;
  };

  return (
    <>
      <button
        ref={buttonRef}
        type="button"
        popoverTarget={popId}
        aria-haspopup="dialog"
        aria-expanded={open}
        aria-controls={popId}
        className="inline-flex min-h-6 items-center gap-1 rounded-sm border border-navy-200 bg-navy-50 px-1.5 text-xs font-semibold text-navy-700 hover:border-navy-300 hover:bg-navy-100"
        aria-label="Estimate: how this fare was estimated"
      >
        Estimate
        <Info aria-hidden className="size-3.5" />
      </button>
      <span
        id={popId}
        popover="auto"
        role="dialog"
        aria-labelledby={`${id}-title`}
        onBeforeToggle={onBeforeToggle}
        className="w-72 max-w-[calc(100vw-24px)] overflow-visible rounded-lg border border-gray-200 bg-white p-4 text-left font-sans text-sm font-normal tracking-normal whitespace-normal text-gray-700 normal-case shadow-lg motion-safe:animate-rise-in"
      >
        <span id={`${id}-title`} className="block font-semibold text-navy-950">
          How this is estimated
        </span>
        <span className="mt-1.5 block">
          {basis ? basis : 'The basis for this estimate has not been recorded yet.'}
          {observedAt ? (
            <>
              {' '}
              Checked{' '}
              <span className="whitespace-nowrap">{formatTravelDate(observedAt.slice(0, 10))}</span>
              .
            </>
          ) : null}
        </span>
        <span className="mt-2 block text-gray-600">
          Airlines set the final group fare. It can be higher or lower than this estimate.
        </span>
        <Link
          href="/how-it-works#fares"
          className="mt-2 inline-block font-semibold text-navy-600 underline underline-offset-2"
        >
          How fares work
        </Link>
        <svg
          aria-hidden
          width="10"
          height="5"
          viewBox="0 0 30 10"
          preserveAspectRatio="none"
          className="absolute top-full left-[calc(var(--ft-arrow-x,24px)-5px)] fill-white in-data-[side=bottom]:top-auto in-data-[side=bottom]:bottom-full in-data-[side=bottom]:rotate-180"
        >
          <polygon points="0,0 30,0 15,10" />
        </svg>
      </span>
    </>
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
