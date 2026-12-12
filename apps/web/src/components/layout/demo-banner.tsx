import { FlaskConical } from 'lucide-react';

/** Always rendered, for every role. There is intentionally no way to dismiss it. */
export function DemoBanner() {
  return (
    <div
      role="note"
      aria-label="Demo notice"
      className="border-b border-warning-200 bg-warning-50 text-warning-800"
    >
      <p className="container-page flex items-center justify-center gap-2 py-1.5 text-center text-xs font-semibold sm:text-sm">
        <FlaskConical aria-hidden className="size-4 shrink-0" />
        <span>
          MVP demo: no real bookings or payments. Groups marked &ldquo;Demo data&rdquo; are samples.
        </span>
      </p>
    </div>
  );
}
