import { Plane } from 'lucide-react';
import { cn } from '@/lib/cn';
import { cityShortName } from '@/lib/cities';

/** "DEL ──✈── PAT" with city names underneath; the codes carry the hierarchy. */
export function RouteLine({
  from,
  to,
  size = 'md',
  className,
}: {
  from: string;
  to: string;
  size?: 'md' | 'lg';
  className?: string;
}) {
  const code = size === 'lg' ? 'text-[2.5rem] leading-none sm:text-[3rem]' : 'text-h3';
  return (
    <div className={cn('flex items-center gap-3', className)}>
      <span className="sr-only">
        {cityShortName(from)} to {cityShortName(to)}
      </span>
      <span
        aria-hidden
        className={cn('font-display font-extrabold tracking-tight text-navy-950', code)}
      >
        {from}
      </span>
      <span aria-hidden className="relative flex min-w-10 flex-1 items-center">
        <span className="h-0 w-full border-t-2 border-dashed border-gray-300" />
        <span className="absolute left-1/2 grid size-7 -translate-x-1/2 place-items-center rounded-full bg-white ring-1 ring-gray-200">
          <Plane className="size-3.5 rotate-45 text-navy-400" />
        </span>
      </span>
      <span
        aria-hidden
        className={cn('font-display font-extrabold tracking-tight text-navy-950', code)}
      >
        {to}
      </span>
    </div>
  );
}
