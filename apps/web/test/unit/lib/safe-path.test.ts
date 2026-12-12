import { describe, expect, it } from 'vitest';
import { safeNextPath } from '@/lib/safe-path';

describe('safeNextPath', () => {
  it('accepts same-site relative paths', () => {
    expect(safeNextPath('/groups/abc?x=1')).toBe('/groups/abc?x=1');
  });
  it.each([
    'https://evil.example',
    '//evil.example',
    '/\\evil.example',
    'groups',
    '/a\nb',
    null,
    42,
  ])('rejects %s', (v) => {
    expect(safeNextPath(v)).toBe('/dashboard');
  });
});
