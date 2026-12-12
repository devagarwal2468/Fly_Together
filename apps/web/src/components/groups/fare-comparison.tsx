import { TrendingDown } from 'lucide-react';
import { Money } from '@/components/ui/money';
import { perPersonFares } from '@/lib/fares';
import type { Group } from '@/lib/server/api/schemas';

type FareGroup = Pick<
  Group,
  | 'estimatedIndividualFare'
  | 'targetGroupFare'
  | 'activeQuote'
  | 'fareEstimate'
  | 'individualFareBasis'
  | 'individualFareObservedAt'
>;

/**
 * Solo fare vs group fare per person, all-inclusive (design spec §3.7). Every number carries an
 * Estimate or Airline quote badge; the saving chip appears only when both numbers exist and the
 * difference is positive, and it says "could", never "will".
 */
export function FareComparison({ group, size = 'md' }: { group: FareGroup; size?: 'md' | 'lg' }) {
  const f = perPersonFares(group);
  const quote = group.activeQuote ?? null;
  const moneySize = size === 'lg' ? 'lg' : 'md';
  return (
    <div className="space-y-3">
      <dl className="space-y-2.5">
        <div className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1">
          <dt className="text-sm text-gray-600">Solo fare (typical)</dt>
          <dd>
            {f.solo != null ? (
              <Money
                amount={f.solo}
                kind="estimate"
                per="person"
                size={moneySize}
                basis={group.individualFareBasis}
                observedAt={group.individualFareObservedAt}
              />
            ) : (
              <span className="text-sm font-medium text-gray-600">No estimate yet</span>
            )}
          </dd>
        </div>
        <div className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1">
          <dt className="text-sm text-gray-600">
            {f.groupKind === 'quote' ? 'Group fare (airline quote)' : 'Group target'}
            <span className="block text-xs text-gray-600">
              incl.{' '}
              <Money amount={f.fee} size="inline" className="[&>[data-money]]:text-gray-600" />{' '}
              service fee
            </span>
          </dt>
          <dd>
            {f.groupAllIn != null ? (
              f.groupKind === 'quote' && quote ? (
                <Money
                  amount={f.groupAllIn}
                  kind="quote"
                  per="person"
                  size={moneySize}
                  validUntil={quote.validUntil}
                />
              ) : (
                <Money
                  amount={f.groupAllIn}
                  kind="estimate"
                  per="person"
                  size={moneySize}
                  basis="Target group fare set by our team from fares seen for this route, plus our service fee"
                  observedAt={null}
                />
              )
            ) : (
              <span className="text-sm font-medium text-gray-600">Not set yet</span>
            )}
          </dd>
        </div>
      </dl>
      {f.saving != null && f.isSaving ? (
        <p className="inline-flex items-center gap-1.5 rounded-md bg-orange-50 px-2.5 py-1.5 text-sm font-semibold text-orange-700">
          <TrendingDown aria-hidden className="size-4" />
          <span>
            You could save ~
            <Money
              amount={f.saving}
              kind="plain"
              size="sm"
              className="[&>[data-money]]:text-orange-700"
            />{' '}
            / person{' '}
            <span className="font-medium">
              ({f.groupKind === 'quote' ? 'vs solo estimate' : 'estimate'})
            </span>
          </span>
        </p>
      ) : null}
    </div>
  );
}
