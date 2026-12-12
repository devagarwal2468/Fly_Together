'use client';

import { useEffect } from 'react';
import { needsPopoverPolyfill } from '@/lib/popover-support';

/** Loads the Popover API polyfill only on browsers without it (see lib/popover-support.ts). */
export function PopoverPolyfill() {
  useEffect(() => {
    if (needsPopoverPolyfill(HTMLElement.prototype)) {
      void import('@oddbird/popover-polyfill').catch(() => {
        /* panels stay hidden (globals.css fallback); nothing else depends on it */
      });
    }
  }, []);
  return null;
}
