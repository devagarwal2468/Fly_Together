import { describe, expect, it } from 'vitest';
import { can } from '../src/permissions';

describe('permissions', () => {
  it('lets travellers manage only their own participation', () => {
    expect(can('USER', 'group:create')).toBe(true);
    expect(can('USER', 'group:join')).toBe(true);
    expect(can('USER', 'group:update-status')).toBe(false);
    expect(can('USER', 'quote:create')).toBe(false);
    expect(can('USER', 'passengers:view')).toBe(false);
    expect(can('USER', 'analytics:view')).toBe(false);
  });
  it('lets admins run operations', () => {
    for (const a of [
      'group:update-status',
      'quote:create',
      'passengers:view',
      'analytics:view',
    ] as const) {
      expect(can('ADMIN', a)).toBe(true);
    }
  });
  it('lets only admins view the user directory', () => {
    expect(can('USER', 'users:view')).toBe(false);
    expect(can('ADMIN', 'users:view')).toBe(true);
  });
});
