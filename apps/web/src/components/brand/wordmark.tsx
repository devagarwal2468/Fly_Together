import Link from 'next/link';
import { cn } from '@/lib/cn';

/**
 * Original mark: two travellers' points joined by one shared route arc. Deliberately avoids
 * sunrise and ascending-"A" motifs (design spec §1.8).
 */
export function Mark({ className, inverted = false }: { className?: string; inverted?: boolean }) {
  return (
    <svg viewBox="0 0 32 32" aria-hidden className={cn('size-8 shrink-0', className)}>
      <rect width="32" height="32" rx="9" fill={inverted ? '#FFFFFF' : '#2563EB'} />
      <path
        d="M8.5 21.5C11 12.5 21 10 24 11"
        fill="none"
        stroke={inverted ? '#2563EB' : '#FFFFFF'}
        strokeWidth="2"
        strokeLinecap="round"
        strokeDasharray="0.1 4"
      />
      <circle cx="8.5" cy="21.5" r="3" fill={inverted ? '#2563EB' : '#FFFFFF'} />
      <circle cx="23.5" cy="11" r="3" fill={inverted ? '#1D4ED8' : '#FFFFFF'} />
      <circle cx="13" cy="23.5" r="2" fill={inverted ? '#93C5FD' : '#BFDBFE'} />
    </svg>
  );
}

export function Wordmark({
  inverted = false,
  className,
}: {
  inverted?: boolean;
  className?: string;
}) {
  return (
    <Link
      href="/"
      className={cn('inline-flex min-h-11 items-center gap-2.5 rounded-md', className)}
    >
      <Mark inverted={inverted} />
      <span className="flex items-baseline gap-1 font-display">
        <span
          className={cn(
            'text-[1.1875rem] font-extrabold tracking-[-0.02em]',
            inverted ? 'text-white' : 'text-navy-950',
          )}
        >
          FlyTogether
        </span>{' '}
        <span
          className={cn(
            'text-xs font-bold tracking-[0.08em] uppercase',
            inverted ? 'text-navy-300' : 'text-blue-700',
          )}
        >
          India
        </span>
      </span>
      {/* Name comes from the visible text (WCAG 2.5.3), so voice users can say what they see. */}
      <span className="sr-only">, home</span>
    </Link>
  );
}
