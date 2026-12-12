export function DashboardSkeleton({ label = 'Loading' }: { label?: string }) {
  return (
    <div className="space-y-4" aria-busy="true" aria-label={label}>
      <div className="h-9 w-64 rounded-md bg-gray-200/70" />
      <div className="h-28 rounded-xl bg-white ring-1 ring-gray-200" />
      <div className="h-40 rounded-xl bg-white ring-1 ring-gray-200" />
    </div>
  );
}
