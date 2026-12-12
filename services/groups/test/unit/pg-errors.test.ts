import { describe, expect, it } from 'vitest';
import { isUniqueViolation, sqlState } from '../../src/db/pg-errors';

describe('pg error helpers', () => {
  const driverError = Object.assign(new Error('dup'), {
    code: '23505',
    constraint: 'group_members_active_uq',
  });
  const wrapped = Object.assign(new Error('Failed query'), { cause: driverError });

  it('finds the SQLSTATE through drizzle wrappers', () => {
    expect(sqlState(wrapped)).toBe('23505');
    expect(sqlState(new Error('x'))).toBeUndefined();
    expect(sqlState(Object.assign(new Error('x'), { code: 'ECONNRESET' }))).toBeUndefined();
  });

  it('matches unique violations, optionally by constraint', () => {
    expect(isUniqueViolation(wrapped)).toBe(true);
    expect(isUniqueViolation(wrapped, 'group_members_active_uq')).toBe(true);
    expect(isUniqueViolation(wrapped, 'other')).toBe(false);
    expect(isUniqueViolation(new Error('x'))).toBe(false);
  });
});
