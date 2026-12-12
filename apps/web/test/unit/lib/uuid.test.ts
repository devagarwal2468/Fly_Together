import { webcrypto } from 'node:crypto';
import { z } from 'zod';
import { describe, expect, it } from 'vitest';
import { newUuid } from '@/lib/uuid';

/** A browser on plain http: getRandomValues exists, randomUUID does not. */
const insecureContext = { getRandomValues: webcrypto.getRandomValues.bind(webcrypto) };

describe('newUuid', () => {
  it('uses crypto.randomUUID when the browser has it', () => {
    expect(
      newUuid({ ...insecureContext, randomUUID: () => '00000000-0000-4000-8000-000000000000' }),
    ).toBe('00000000-0000-4000-8000-000000000000');
  });

  it('builds a v4 UUID the join action accepts when randomUUID is missing (plain-http page)', () => {
    const ids = Array.from({ length: 500 }, () => newUuid(insecureContext));
    for (const id of ids) {
      expect(z.uuid().safeParse(id).success).toBe(true);
      expect(id).toMatch(/^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/);
    }
    expect(new Set(ids).size).toBe(ids.length);
  });
});
