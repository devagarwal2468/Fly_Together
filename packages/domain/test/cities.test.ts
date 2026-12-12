import { describe, expect, it } from 'vitest';
import { resolveCity, CITIES } from '../src/cities';

describe('city catalogue', () => {
  it('resolves by IATA code, name and common alias, case-insensitively', () => {
    expect(resolveCity('BLR')?.code).toBe('BLR');
    expect(resolveCity('bangalore')?.code).toBe('BLR');
    expect(resolveCity('Bengaluru ')?.code).toBe('BLR');
    expect(resolveCity('Bombay')?.code).toBe('BOM');
    expect(resolveCity('new delhi')?.code).toBe('DEL');
  });
  it('returns undefined for unknown cities', () => {
    expect(resolveCity('Atlantis')).toBeUndefined();
  });
  it('has unique codes', () => {
    const codes = CITIES.map((c) => c.code);
    expect(new Set(codes).size).toBe(codes.length);
  });
});
