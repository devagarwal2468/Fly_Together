/**
 * Minimal anchored positioning for native popovers (top layer, `position: fixed`), replacing
 * floating-ui on public pages. Covers what the app needs: top/bottom side with flipping, start/end
 * alignment, clamping into the viewport, available height and an arrow offset.
 */

export type Side = 'top' | 'bottom';
export type Align = 'start' | 'end';

export interface PlaceOptions {
  side?: Side;
  align?: Align;
  /** Gap between anchor and box, px. */
  offset?: number;
  /** Minimum distance from the viewport edges, px. */
  padding?: number;
  /** Give the box the anchor's width (listboxes under an input). */
  matchWidth?: boolean;
  /**
   * Stay on the preferred side (capping the height) while at least this much room is left there.
   * Without it the box flips whenever it does not fit whole.
   */
  minHeight?: number;
}

interface Box {
  width: number;
  height: number;
}
interface Rect extends Box {
  left: number;
  top: number;
  right: number;
  bottom: number;
}

export interface Placement {
  side: Side;
  top: number;
  left: number;
  /** Height available on the chosen side, for `max-height`. */
  available: number;
  /** Anchor centre relative to the box's left edge, for an arrow. */
  arrowX: number;
}

/** Pure placement maths, unit tested. */
export function computePlacement(
  anchor: Rect,
  box: Box,
  viewport: Box,
  opts: PlaceOptions = {},
): Placement {
  const { side = 'bottom', align = 'start', offset = 8, padding = 12 } = opts;
  const above = anchor.top - offset - padding;
  const below = viewport.height - anchor.bottom - offset - padding;
  const needed = Math.min(box.height, opts.minHeight ?? box.height);
  let chosen = side;
  if (side === 'bottom' && below < needed && above > below) chosen = 'top';
  if (side === 'top' && above < needed && below > above) chosen = 'bottom';
  const available = Math.max(0, chosen === 'bottom' ? below : above);
  const height = Math.min(box.height, available);
  const top = chosen === 'bottom' ? anchor.bottom + offset : anchor.top - offset - height;
  const rawLeft = align === 'start' ? anchor.left : anchor.right - box.width;
  const left = Math.max(padding, Math.min(rawLeft, viewport.width - padding - box.width));
  const arrowX = Math.max(12, Math.min(anchor.left + anchor.width / 2 - left, box.width - 12));
  return { side: chosen, top, left, available, arrowX };
}

function viewportBox(): Box {
  const vv = window.visualViewport;
  return vv
    ? { width: vv.width + vv.offsetLeft, height: vv.height + vv.offsetTop }
    : { width: window.innerWidth, height: window.innerHeight };
}

/** Measures and positions `floating` next to `anchor` once. */
export function place(anchor: Element, floating: HTMLElement, opts: PlaceOptions = {}): Placement {
  const a = anchor.getBoundingClientRect();
  if (opts.matchWidth) floating.style.width = `${a.width}px`;
  const f = floating.getBoundingClientRect();
  const p = computePlacement(a, f, viewportBox(), opts);
  const s = floating.style;
  s.position = 'fixed';
  s.margin = '0';
  s.inset = 'auto';
  s.top = `${p.top}px`;
  s.left = `${p.left}px`;
  s.setProperty('--ft-available-h', `${p.available}px`);
  s.setProperty('--ft-arrow-x', `${p.arrowX}px`);
  floating.dataset.side = p.side;
  return p;
}

/**
 * Positions `floating` before the next paint and keeps it attached while the page scrolls or
 * resizes. Returns a cleanup function.
 */
export function autoPlace(
  anchor: Element,
  floating: HTMLElement,
  opts: PlaceOptions = {},
): () => void {
  let frame = requestAnimationFrame(() => place(anchor, floating, opts));
  const update = (e?: Event) => {
    if (e?.target === floating) return; // scrolling inside the popover itself
    cancelAnimationFrame(frame);
    frame = requestAnimationFrame(() => place(anchor, floating, opts));
  };
  const vv = window.visualViewport;
  window.addEventListener('scroll', update, { capture: true, passive: true });
  window.addEventListener('resize', update, { passive: true });
  vv?.addEventListener('resize', update, { passive: true });
  vv?.addEventListener('scroll', update, { passive: true });
  return () => {
    cancelAnimationFrame(frame);
    window.removeEventListener('scroll', update, { capture: true });
    window.removeEventListener('resize', update);
    vv?.removeEventListener('resize', update);
    vv?.removeEventListener('scroll', update);
  };
}
