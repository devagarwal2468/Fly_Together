import { describe, expect, it } from 'vitest';
import { needsPopoverPolyfill } from '@/lib/popover-support';

describe('needsPopoverPolyfill', () => {
  it('is false when the browser has the Popover API (no extra JS is downloaded)', () => {
    const proto = { showPopover() {}, hidePopover() {}, togglePopover() {}, popover: null };
    expect(needsPopoverPolyfill(proto)).toBe(false);
  });
  it('is true on browsers without it (e.g. Safari < 17 on iOS 16)', () => {
    expect(needsPopoverPolyfill({})).toBe(true);
  });
  it('is true when only part of the API exists', () => {
    expect(needsPopoverPolyfill({ showPopover() {} })).toBe(true);
  });
});
