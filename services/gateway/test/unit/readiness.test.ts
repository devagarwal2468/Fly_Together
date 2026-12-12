import { describe, expect, it, vi } from 'vitest';
import { cachedCheck } from '../../src/services/upstreams';

describe('cachedCheck (F13: /health/ready must not amplify traffic to upstreams)', () => {
  it('reuses a result for the TTL and re-checks afterwards', async () => {
    let now = 0;
    const check = vi.fn(async () => true);
    const ready = cachedCheck(check, 2000, () => now);
    await ready();
    await ready();
    await ready();
    expect(check).toHaveBeenCalledTimes(1);
    now = 2500;
    await ready();
    expect(check).toHaveBeenCalledTimes(2);
  });

  it('shares one in-flight check between concurrent callers', async () => {
    const check = vi.fn(() => new Promise<boolean>((r) => setTimeout(() => r(true), 20)));
    const ready = cachedCheck(check, 2000, () => 0);
    await Promise.all([ready(), ready(), ready()]);
    expect(check).toHaveBeenCalledTimes(1);
  });
});
