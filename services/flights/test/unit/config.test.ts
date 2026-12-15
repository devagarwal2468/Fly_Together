import { describe, expect, it } from 'vitest';
import { loadFlightsConfig } from '../../src/config';

describe('flights config', () => {
  it('applies defaults and needs no database, even in production', () => {
    expect(loadFlightsConfig({ NODE_ENV: 'production' })).toMatchObject({
      SERVICE_NAME: 'flights',
      PORT: 4004,
      SEARCH_CACHE_SIZE: 2000,
      PUBLIC_CACHE_SECONDS: 3600,
    });
  });
  it('rejects bad values with a readable message', () => {
    expect(() => loadFlightsConfig({ PORT: 'x' })).toThrow(/PORT/);
    expect(() => loadFlightsConfig({ SEARCH_CACHE_SIZE: '-1' })).toThrow(/SEARCH_CACHE_SIZE/);
  });
});
