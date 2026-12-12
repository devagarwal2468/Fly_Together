import { describe, expect, it } from 'vitest';
import { ValidationError } from '@ft/platform';
import { decodeCursor, encodeCursor } from '../../src/services/cursor';

describe('inbox cursor', () => {
  const pos = {
    createdAt: new Date('2026-12-12T10:00:00.123Z'),
    id: '6f1c0f4e-7d3a-4b8e-9a51-2a8f3c1d9e00',
  };
  it('round-trips an opaque position', () => {
    const c = encodeCursor(pos);
    expect(c).toMatch(/^[A-Za-z0-9_-]+$/);
    expect(decodeCursor(c)).toEqual(pos);
  });
  it.each(['', 'not-base64!', Buffer.from('2026-12-12|nope').toString('base64url')])(
    'rejects a tampered cursor %#',
    (c) => {
      expect(() => decodeCursor(c)).toThrow(ValidationError);
    },
  );
});
