import { describe, expect, it } from 'vitest';
import { describeDeadline } from '@/lib/countdown';

const NOW = new Date('2026-10-13T08:00:00Z');

describe('describeDeadline', () => {
  it('shows days and hours when more than a day remains', () => {
    const d = describeDeadline('2026-10-16T12:30:00Z', NOW);
    expect(d.expired).toBe(false);
    expect(d.urgent).toBe(false);
    expect(d.relative).toBe('3d 4h');
  });

  it('shows hours and minutes and flags urgency under 24 hours', () => {
    const d = describeDeadline('2026-10-13T13:45:00Z', NOW);
    expect(d.urgent).toBe(true);
    expect(d.relative).toBe('5h 45m');
  });

  it('shows minutes only in the final hour', () => {
    expect(describeDeadline('2026-10-13T08:20:00Z', NOW).relative).toBe('20m');
  });

  it('reports "today" when the urgent deadline falls on the same IST calendar day', () => {
    // 08:00Z = 13:30 IST; 18:29Z = 23:59 IST same day.
    const d = describeDeadline('2026-10-13T18:29:00Z', NOW);
    expect(d.isToday).toBe(true);
    expect(d.timeOfDay).toBe('23:59');
  });

  it('marks past deadlines as expired', () => {
    const d = describeDeadline('2026-10-13T07:59:00Z', NOW);
    expect(d.expired).toBe(true);
    expect(d.relative).toBe('');
  });

  it('is deterministic: depends only on the deadline and the supplied clock', () => {
    const a = describeDeadline('2026-10-20T00:00:00Z', NOW);
    const b = describeDeadline('2026-10-20T00:00:00Z', new Date(NOW));
    expect(a).toEqual(b);
  });

  it('treats an invalid timestamp as expired rather than inventing a deadline', () => {
    expect(describeDeadline('garbage', NOW).expired).toBe(true);
  });
});
