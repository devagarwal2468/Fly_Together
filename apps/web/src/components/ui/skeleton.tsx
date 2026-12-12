import { cn } from '@/lib/cn';

/** Static grey block; shimmer is skipped entirely so reduced-motion users see the same thing. */
export function Skeleton({ className }: { className?: string }) {
  return <div aria-hidden className={cn('rounded-md bg-gray-100', className)} />;
}
