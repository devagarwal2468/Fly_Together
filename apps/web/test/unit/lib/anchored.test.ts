import { describe, expect, it } from 'vitest';
import { computePlacement } from '@/lib/anchored';

const rect = (left: number, top: number, width: number, height: number) => ({
  left,
  top,
  width,
  height,
  right: left + width,
  bottom: top + height,
});
const viewport = { width: 390, height: 800 };

describe('computePlacement', () => {
  it('places below the anchor, aligned to its start, with the offset', () => {
    const p = computePlacement(rect(20, 100, 200, 40), { width: 250, height: 300 }, viewport, {
      side: 'bottom',
      align: 'start',
      offset: 8,
    });
    expect(p).toMatchObject({ side: 'bottom', top: 148, left: 20 });
  });

  it('places above the anchor when asked and there is room', () => {
    const p = computePlacement(rect(20, 500, 80, 24), { width: 288, height: 150 }, viewport, {
      side: 'top',
      align: 'start',
      offset: 6,
    });
    expect(p).toMatchObject({ side: 'top', top: 500 - 6 - 150 });
  });

  it('flips to the other side when the preferred side is too small and the other is larger', () => {
    const p = computePlacement(rect(20, 30, 80, 24), { width: 288, height: 150 }, viewport, {
      side: 'top',
      align: 'start',
      offset: 6,
    });
    expect(p.side).toBe('bottom');
    expect(p.top).toBe(30 + 24 + 6);
  });

  it('keeps the box inside the viewport padding horizontally', () => {
    const p = computePlacement(rect(300, 100, 60, 24), { width: 288, height: 100 }, viewport, {
      side: 'bottom',
      align: 'start',
      offset: 6,
      padding: 12,
    });
    expect(p.left).toBe(390 - 12 - 288);
  });

  it('aligns the end edges for align="end"', () => {
    const p = computePlacement(rect(300, 10, 44, 44), { width: 256, height: 200 }, viewport, {
      side: 'bottom',
      align: 'end',
      offset: 8,
    });
    expect(p.left).toBe(344 - 256);
  });

  it('reports the space available on the chosen side', () => {
    const p = computePlacement(rect(20, 600, 200, 40), { width: 200, height: 320 }, viewport, {
      side: 'bottom',
      align: 'start',
      offset: 8,
      padding: 12,
    });
    // Below: 800 - 640 - 8 - 12 = 140; above: 600 - 8 - 12 = 580, so it flips.
    expect(p.side).toBe('top');
    expect(p.available).toBe(580);
    expect(p.top).toBe(600 - 8 - 320);
  });

  it('points the arrow at the anchor centre, clamped inside the box', () => {
    const p = computePlacement(rect(20, 500, 80, 24), { width: 288, height: 150 }, viewport, {
      side: 'top',
      align: 'start',
      offset: 6,
      padding: 12,
    });
    expect(p.arrowX).toBe(60 - p.left);
  });

  it('with minHeight, stays on the preferred side while that much room is left, capping the height', () => {
    const anchor = rect(20, 600, 200, 54); // bottom 654: 226px below, 580px above
    const box = { width: 288, height: 320 };
    expect(
      computePlacement(
        anchor,
        box,
        { width: 1440, height: 900 },
        { side: 'bottom', offset: 8, padding: 12 },
      ).side,
    ).toBe('top');
    const p = computePlacement(
      anchor,
      box,
      { width: 1440, height: 900 },
      { side: 'bottom', offset: 8, padding: 12, minHeight: 200 },
    );
    expect(p).toMatchObject({ side: 'bottom', top: 662, available: 226 });
    const tight = computePlacement(
      rect(20, 700, 200, 54),
      box,
      { width: 1440, height: 900 },
      { side: 'bottom', offset: 8, padding: 12, minHeight: 200 },
    );
    expect(tight.side).toBe('top');
  });
});
