'use client';

import { useCallback, useSyncExternalStore } from 'react';

/**
 * The current time, quantised to `intervalMs`, or null during server rendering and hydration.
 * Keeps clock reads out of prerendered output (cacheComponents) and ticks without effects.
 */
export function useNow(intervalMs = 60_000): Date | null {
  const subscribe = useCallback(
    (onChange: () => void) => {
      const t = window.setInterval(onChange, Math.min(intervalMs, 60_000));
      return () => window.clearInterval(t);
    },
    [intervalMs],
  );
  const ms = useSyncExternalStore(
    subscribe,
    () => Math.floor(Date.now() / intervalMs) * intervalMs,
    () => null,
  );
  return ms == null ? null : new Date(ms);
}
