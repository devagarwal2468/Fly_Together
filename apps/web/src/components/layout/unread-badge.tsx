/**
 * Unread-count bubble for the Alerts tab. Plain component (no directive) so the server can render
 * it into the client nav's slot. Placed after the label in the DOM, so screen readers say
 * "Alerts, 3 unread"; drawn over the icon with absolute positioning.
 */
export function UnreadBadgeView({ count }: { count: number }) {
  if (count <= 0) return null;
  const shown = count > 99 ? '99+' : String(count);
  return (
    <>
      <span
        aria-hidden
        className="absolute top-1.5 left-[calc(50%+0.25rem)] min-w-[1.125rem] rounded-full bg-navy-900 px-1 text-center text-[0.6875rem] leading-[1.125rem] font-bold text-white ring-2 ring-white"
      >
        {shown}
      </span>
      <span className="sr-only">{`, ${shown} unread`}</span>
    </>
  );
}
