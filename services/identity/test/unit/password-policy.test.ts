import { describe, expect, it } from 'vitest';
import { checkPasswordPolicy, COMMON_PASSWORDS } from '../../src/services/password-policy';

describe('password policy (blocklist + context words)', () => {
  const email = 'asha.rawat@example.com';

  it('accepts a long, uncommon passphrase', () => {
    expect(checkPasswordPolicy('monsoon kites over the ghats', { email })).toEqual([]);
  });

  it('ships a blocklist of about 100 lowercase entries', () => {
    expect(COMMON_PASSWORDS.size).toBeGreaterThanOrEqual(90);
    expect(COMMON_PASSWORDS.size).toBeLessThanOrEqual(150);
    for (const p of COMMON_PASSWORDS) expect(p).toBe(p.toLowerCase());
  });

  it.each(['123456789012345', 'passwordpassword', 'qwertyuiopasdfgh', 'iloveyouiloveyou'])(
    'rejects the common password %s',
    (pw) => {
      expect(checkPasswordPolicy(pw, { email })).toEqual([
        { path: 'password', message: 'This password is too common, choose another' },
      ]);
    },
  );

  it('compares against the blocklist case-insensitively', () => {
    expect(checkPasswordPolicy('PasswordPassword', { email })).toHaveLength(1);
    expect(checkPasswordPolicy('QWERTYUIOPASDFGH', { email })).toHaveLength(1);
  });

  it('rejects a password containing the email local part, in any case', () => {
    const issues = checkPasswordPolicy('my name is Asha.Rawat ok', { email });
    expect(issues).toEqual([
      { path: 'password', message: 'Password must not contain your email address' },
    ]);
  });

  it('does not apply the local-part rule to very short local parts (would block normal words)', () => {
    expect(
      checkPasswordPolicy('a quiet evening by the river', { email: 'ab@example.com' }),
    ).toEqual([]);
  });

  it('rejects the service name as a context-specific word (NIST 800-63B)', () => {
    expect(checkPasswordPolicy('flytogether india 2026', { email })).toHaveLength(1);
  });
});
