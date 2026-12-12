import Link from 'next/link';

/** Plain-language refund and cancellation summary shown on every group (requirement R5). */
export function RefundSummary() {
  return (
    <div className="space-y-3 text-sm text-gray-700">
      <ul className="space-y-2.5">
        <li className="flex gap-2.5">
          <span aria-hidden className="mt-2 size-1.5 shrink-0 rounded-full bg-navy-400" />
          <span>
            <strong className="font-semibold text-navy-900">Before you confirm:</strong> leave any
            time, free. In this MVP nothing is ever charged.
          </span>
        </li>
        <li className="flex gap-2.5">
          <span aria-hidden className="mt-2 size-1.5 shrink-0 rounded-full bg-navy-400" />
          <span>
            <strong className="font-semibold text-navy-900">
              If the group does not reach its minimum
            </strong>{' '}
            or no acceptable quote arrives, the group closes and nobody owes anything.
          </span>
        </li>
        <li className="flex gap-2.5">
          <span aria-hidden className="mt-2 size-1.5 shrink-0 rounded-full bg-navy-400" />
          <span>
            <strong className="font-semibold text-navy-900">After you confirm a quote,</strong> the
            airline&apos;s group rules apply. They are listed with the quote (deposit, name
            deadline, cancellation terms).
          </span>
        </li>
        <li className="flex gap-2.5">
          <span aria-hidden className="mt-2 size-1.5 shrink-0 rounded-full bg-navy-400" />
          <span>
            <strong className="font-semibold text-navy-900">If the airline cancels,</strong>{' '}
            passenger rights under DGCA rules apply.
          </span>
        </li>
      </ul>
      <Link
        href="/legal/refunds"
        className="inline-block font-semibold text-navy-600 underline underline-offset-2"
      >
        Read the full refund policy
      </Link>
    </div>
  );
}
