import { formatINR } from '@ft/domain';
import { cn } from '@/lib/cn';
import { formatTravelDate } from '@/lib/format';
import { EstimateBadge, QuoteBadge } from './fare-badges';

export type MoneyKind = 'estimate' | 'quote' | 'paid' | 'plain';
export type MoneySize = 'inline' | 'sm' | 'md' | 'lg' | 'xl';

const sizes: Record<MoneySize, string> = {
  inline: 'font-semibold text-[1em]',
  sm: 'text-sm font-semibold',
  md: 'text-base font-bold',
  lg: 'text-price-lg',
  xl: 'text-price-xl',
};

const perLabel = { person: '/ person', seat: '/ seat', total: 'total' } as const;

export interface MoneyProps {
  /** Integer paise. */
  amount: number;
  /**
   * estimate: rounded to whole rupees and always followed by an Estimate badge.
   * quote: exact paise, followed by an Airline quote badge when `validUntil` is given.
   */
  kind?: MoneyKind;
  per?: keyof typeof perLabel;
  size?: MoneySize;
  /** Estimate basis, e.g. "Lowest fare seen on airline site". */
  basis?: string | null;
  /** When the estimate was observed (YYYY-MM-DD or ISO). */
  observedAt?: string | null;
  validUntil?: string | null;
  /** Hide the badge where a surrounding element already labels the amount (e.g. a table column). */
  hideBadge?: boolean;
  className?: string;
  signed?: boolean;
}

/**
 * The single way an amount is rendered. Uses the display font (Plus Jakarta Sans), whose
 * latin-ext file carries the ₹ glyph, with tabular numerals. See design spec §3.15.
 */
export function Money({
  amount,
  kind = 'plain',
  per,
  size = 'md',
  basis,
  observedAt,
  validUntil,
  hideBadge = false,
  className,
  signed = false,
}: MoneyProps) {
  const value = kind === 'estimate' ? Math.round(amount / 100) * 100 : amount;
  const text = (signed && value > 0 ? '+' : '') + formatINR(value);
  return (
    <span className={cn('inline-flex flex-wrap items-baseline gap-x-1.5 gap-y-1', className)}>
      <span data-money className={cn('font-display whitespace-nowrap text-navy-950', sizes[size])}>
        {kind === 'estimate' ? <span className="sr-only">Estimated </span> : null}
        {text}
      </span>
      {per ? <span className="text-sm font-medium text-gray-600">{perLabel[per]}</span> : null}
      {!hideBadge && kind === 'estimate' ? (
        <EstimateBadge basis={basis ?? null} observedAt={observedAt ?? null} />
      ) : null}
      {!hideBadge && kind === 'quote' && validUntil ? <QuoteBadge validUntil={validUntil} /> : null}
    </span>
  );
}

/** Text describing an estimate's basis for places without a popover. */
export function estimateBasisText(basis: string | null, observedAt: string | null): string {
  const when = observedAt ? ` Checked ${formatTravelDate(observedAt.slice(0, 10))}.` : '';
  return basis ? `${basis}.${when}` : `Basis not recorded yet.${when}`;
}
