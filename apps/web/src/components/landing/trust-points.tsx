import { BadgeCheck, CircleSlash, Wallet } from 'lucide-react';
import { cn } from '@/lib/cn';

/** The product's three promises, shown on the home page and beside search results. */
export const TRUST_POINTS = [
  { icon: Wallet, text: 'No payment to join a group' },
  { icon: BadgeCheck, text: 'Prices are estimates until an airline quotes' },
  { icon: CircleSlash, text: 'Leave any time before you confirm' },
] as const;

export function TrustPoints({ className }: { className?: string }) {
  return (
    <ul className={cn('text-sm text-gray-700', className)}>
      {TRUST_POINTS.map(({ icon: Icon, text }) => (
        <li key={text} className="flex items-center gap-2">
          <Icon aria-hidden className="size-4 shrink-0 text-navy-600" />
          {text}
        </li>
      ))}
    </ul>
  );
}
