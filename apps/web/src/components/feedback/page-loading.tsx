import { Skeleton } from '@/components/ui/skeleton';

/**
 * Generic route-level loading skeleton: a header block and content cards matching the common
 * page layout. Static grey blocks, no shimmer (reduced-motion safe).
 */
export function PageLoading({ label = 'Loading', cards = 3 }: { label?: string; cards?: number }) {
  return (
    <div
      role="status"
      aria-live="polite"
      aria-busy="true"
      className="container-page py-10 md:py-14"
    >
      <span className="sr-only">{label}</span>
      <div className="max-w-[42rem] space-y-3">
        <Skeleton className="h-3 w-28" />
        <Skeleton className="h-10 w-3/4" />
        <Skeleton className="h-5 w-full" />
      </div>
      <div className="mt-10 grid gap-4 md:grid-cols-2 lg:grid-cols-3">
        {Array.from({ length: cards }, (_, i) => (
          <div
            key={i}
            className="space-y-4 rounded-xl border border-gray-200 bg-white p-5 shadow-sm"
          >
            <Skeleton className="h-7 w-40" />
            <Skeleton className="h-4 w-56" />
            <Skeleton className="h-2 w-full rounded-full" />
            <Skeleton className="h-5 w-full" />
            <Skeleton className="h-5 w-2/3" />
          </div>
        ))}
      </div>
    </div>
  );
}
