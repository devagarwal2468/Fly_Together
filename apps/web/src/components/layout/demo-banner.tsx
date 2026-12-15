import { FlaskConical } from 'lucide-react';

/** Always rendered, for every role. There is intentionally no way to dismiss it. */
export function DemoBanner() {
  return (
    <div
      role="note"
      aria-label="Demo notice"
      className="border-b border-gray-200 bg-gray-50 text-gray-600"
    >
      <p className="container-page flex items-center justify-center gap-2 py-1.5 text-center text-xs font-medium">
        <FlaskConical aria-hidden className="size-3.5 shrink-0 text-gray-500" />
        <span>
          Student demo: no real bookings or payments. Groups marked &ldquo;Demo data&rdquo; are
          samples.
        </span>
      </p>
    </div>
  );
}
