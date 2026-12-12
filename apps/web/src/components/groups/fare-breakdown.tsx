import { Money } from '@/components/ui/money';
import { formatDeadline } from '@/lib/format';
import type { Group } from '@/lib/server/api/schemas';
import { PLATFORM_FEE_PER_SEAT_PAISE } from '@/lib/savings';

function Row({ label, children, strong = false, hint }: { label: string; children: React.ReactNode; strong?: boolean; hint?: string }) {
  return (
    <div className={strong ? 'flex items-baseline justify-between gap-4 border-t border-gray-200 pt-3' : 'flex items-baseline justify-between gap-4'}>
      <dt className={strong ? 'font-semibold text-navy-950' : 'text-gray-700'}>
        {label}
        {hint ? <span className="block text-xs text-gray-600">{hint}</span> : null}
      </dt>
      <dd className="text-right">{children}</dd>
    </div>
  );
}

/**
 * Itemised price (requirement R6): group fare, our fee, tax on the fee and the total, with the
 * solo-fare comparison. Quote terms (deposit, balance, name deadline, cancellation) are listed
 * when an airline quote exists. Nothing is hidden behind a later step.
 */
export function FareBreakdown({ group }: { group: Group }) {
  const fe = group.fareEstimate ?? null;
  const quote = group.activeQuote ?? null;
  const kind = quote ? 'quote' : 'estimate';
  const seats = fe?.seats ?? group.myMembership?.seats ?? 1;
  const groupFarePerSeat = quote?.farePerSeat ?? group.targetGroupFare;

  return (
    <div className="space-y-5">
      {groupFarePerSeat == null ? (
        <p className="text-sm text-gray-600">
          No group fare yet. Our team sets a target once enough travellers join, and the real price comes
          only from an airline quote.
        </p>
      ) : (
        <dl className="space-y-2.5 text-sm">
          {quote && quote.baseFarePerSeat != null ? (
            <Row label="Airline base fare" hint="per seat">
              <Money amount={quote.baseFarePerSeat} kind="quote" size="sm" />
            </Row>
          ) : null}
          {quote && quote.taxesAndFeesPerSeat != null ? (
            <Row label="Airline taxes and fees" hint="per seat">
              <Money amount={quote.taxesAndFeesPerSeat} kind="quote" size="sm" />
            </Row>
          ) : null}
          <Row label={`Group fare × ${seats}`} hint={quote ? 'Airline quote' : 'Target estimate'}>
            <Money amount={fe?.groupFareTotal ?? groupFarePerSeat * seats} kind={kind} size="sm" hideBadge />
          </Row>
          <Row label={`FlyTogether service fee × ${seats}`}>
            <Money amount={fe?.platformFeeTotal ?? PLATFORM_FEE_PER_SEAT_PAISE * seats} size="sm" />
          </Row>
          {fe && fe.feeTax > 0 ? (
            <Row label="Tax on service fee">
              <Money amount={fe.feeTax} size="sm" />
            </Row>
          ) : null}
          <Row label={seats === 1 ? 'Total for 1 traveller' : `Total for ${seats} travellers`} strong>
            <Money
              amount={fe?.totalPayable ?? (groupFarePerSeat + PLATFORM_FEE_PER_SEAT_PAISE) * seats}
              kind={kind}
              size="md"
              validUntil={quote?.validUntil}
              basis={kind === 'estimate' ? 'Target group fare plus our service fee' : undefined}
            />
          </Row>
          {group.estimatedIndividualFare != null ? (
            <Row label={`Solo fares × ${seats}`} hint="for comparison">
              <Money
                amount={fe?.individualFareTotal ?? group.estimatedIndividualFare * seats}
                kind="estimate"
                size="sm"
                basis={group.individualFareBasis}
                observedAt={group.individualFareObservedAt}
              />
            </Row>
          ) : null}
        </dl>
      )}

      {quote ? (
        <div className="rounded-lg border border-success-200 bg-success-50/60 p-4">
          <h3 className="text-sm font-semibold text-navy-950">Quote terms from {quote.airline}</h3>
          <dl className="mt-3 grid gap-x-6 gap-y-3 text-sm sm:grid-cols-2">
            {quote.flightNumber || quote.flightDetails ? (
              <div className="sm:col-span-2">
                <dt className="text-gray-600">Flight</dt>
                <dd className="font-medium text-navy-900">
                  {[quote.flightNumber, quote.flightDetails].filter(Boolean).join(' · ')}
                </dd>
              </div>
            ) : null}
            <div>
              <dt className="text-gray-600">Quote valid until</dt>
              <dd className="font-medium text-navy-900">{formatDeadline(quote.validUntil)}</dd>
            </div>
            {quote.depositPercentBps != null ? (
              <div>
                <dt className="text-gray-600">Deposit asked by airline</dt>
                <dd className="font-medium text-navy-900">{(quote.depositPercentBps / 100).toLocaleString('en-IN')}% of the fare</dd>
              </div>
            ) : null}
            {quote.balanceDueAt ? (
              <div>
                <dt className="text-gray-600">Balance due</dt>
                <dd className="font-medium text-navy-900">{formatDeadline(quote.balanceDueAt)}</dd>
              </div>
            ) : null}
            {quote.nameSubmissionDeadline ? (
              <div>
                <dt className="text-gray-600">Names needed by</dt>
                <dd className="font-medium text-navy-900">{formatDeadline(quote.nameSubmissionDeadline)}</dd>
              </div>
            ) : null}
            {quote.seatsOffered != null ? (
              <div>
                <dt className="text-gray-600">Seats offered</dt>
                <dd className="font-medium text-navy-900">{quote.seatsOffered}</dd>
              </div>
            ) : null}
            {quote.cancellationTerms ? (
              <div className="sm:col-span-2">
                <dt className="text-gray-600">Cancellation terms</dt>
                <dd className="whitespace-pre-line text-navy-900">{quote.cancellationTerms}</dd>
              </div>
            ) : null}
            {quote.conditions ? (
              <div className="sm:col-span-2">
                <dt className="text-gray-600">Fare conditions</dt>
                <dd className="whitespace-pre-line text-navy-900">{quote.conditions}</dd>
              </div>
            ) : null}
          </dl>
        </div>
      ) : null}
    </div>
  );
}
