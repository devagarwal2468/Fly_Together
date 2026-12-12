import { describe, expect, it } from 'vitest';
import { buildTimeline, statusTone } from '@/lib/status';

describe('buildTimeline', () => {
  it('marks earlier stages complete, the current one current and later ones upcoming', () => {
    const t = buildTimeline('REQUESTING_QUOTES');
    expect(t.map((s) => s.state)).toEqual([
      'complete',
      'complete',
      'current',
      'upcoming',
      'upcoming',
      'upcoming',
    ]);
    expect(t[2]?.label).toBe('Requesting Airline Quotes');
  });

  it('marks the final stage complete once booking is confirmed', () => {
    const t = buildTimeline('BOOKING_CONFIRMED');
    expect(t.at(-1)?.state).toBe('complete');
    expect(t.filter((s) => s.state === 'current')).toHaveLength(0);
  });

  it('shows a cancelled group as blocked at the first unfinished stage', () => {
    const t = buildTimeline('CANCELLED');
    expect(t[0]?.state).toBe('blocked');
    expect(t.slice(1).every((s) => s.state === 'upcoming')).toBe(true);
  });

  it('can show where a cancelled group stopped', () => {
    const t = buildTimeline('CANCELLED', { cancelledAfter: 'MIN_REACHED' });
    expect(t.map((s) => s.state).slice(0, 3)).toEqual(['complete', 'complete', 'blocked']);
  });

  it('treats unknown statuses defensively as the first stage', () => {
    expect(buildTimeline('SOMETHING_NEW')[0]?.state).toBe('current');
  });
});

describe('statusTone', () => {
  it('maps statuses to the badge tones from the design spec', () => {
    expect(statusTone('GATHERING')).toBe('navy');
    expect(statusTone('MIN_REACHED')).toBe('success');
    expect(statusTone('REQUESTING_QUOTES')).toBe('info');
    expect(statusTone('PASSENGER_CONFIRMATION')).toBe('warning');
    expect(statusTone('BOOKING_CONFIRMED')).toBe('success-solid');
    expect(statusTone('CANCELLED')).toBe('neutral');
  });
});
