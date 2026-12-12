/**
 * True when the browser lacks the native Popover API (Chrome < 114, Firefox < 125, Safari < 17).
 * Older iPhones that cannot move past iOS 16 are still common in India, so those browsers get the
 * polyfill; every other browser downloads nothing extra.
 */
export function needsPopoverPolyfill(proto: object): boolean {
  return !(
    'popover' in proto &&
    typeof (proto as { showPopover?: unknown }).showPopover === 'function' &&
    typeof (proto as { hidePopover?: unknown }).hidePopover === 'function' &&
    typeof (proto as { togglePopover?: unknown }).togglePopover === 'function'
  );
}
