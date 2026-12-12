import { describe, expect, it } from 'vitest';
import {
  eventKeyIssues,
  isPlaceholderSecret,
  parseEventVerifyKeys,
  resolveEventVerifyKeys,
} from '../src/event-keys';

const ID = 'i'.repeat(40);
const ID_NEXT = 'j'.repeat(40);
const GR = 'g'.repeat(40);

describe('parseEventVerifyKeys (F9: one key per producer)', () => {
  it('parses source:secret pairs and keeps up to two keys per source for rotation', () => {
    const r = parseEventVerifyKeys(`identity:${ID}, groups:${GR},identity:${ID_NEXT}`);
    expect(r.errors).toEqual([]);
    expect(r.keys).toEqual({ identity: [ID, ID_NEXT], groups: [GR] });
  });

  it('treats an empty value as no keys', () => {
    expect(parseEventVerifyKeys('')).toEqual({ keys: {}, errors: [] });
    expect(parseEventVerifyKeys(' , ')).toEqual({ keys: {}, errors: [] });
  });

  it('keeps colons inside the secret (split on the first colon only)', () => {
    expect(parseEventVerifyKeys(`identity:${'a:b'.repeat(12)}`).keys).toEqual({
      identity: ['a:b'.repeat(12)],
    });
  });

  it('reports malformed entries without echoing the secret', () => {
    const r = parseEventVerifyKeys(`${ID},Identity:${ID},groups:short,identity:${ID_NEXT}`);
    expect(r.errors).toHaveLength(3);
    expect(r.errors.join(' ')).not.toContain(ID);
    expect(r.errors.join(' ')).not.toContain('short');
  });

  it('refuses a third key for one source and the same key twice for one source', () => {
    expect(
      parseEventVerifyKeys(`identity:${ID},identity:${ID_NEXT},identity:${'k'.repeat(40)}`).errors,
    ).toEqual([expect.stringMatching(/identity.*at most 2/)]);
    expect(parseEventVerifyKeys(`identity:${ID},identity:${ID}`).errors).toEqual([
      expect.stringMatching(/identity.*twice/),
    ]);
  });
});

describe('isPlaceholderSecret', () => {
  it('flags the published placeholders and dev-only values', () => {
    expect(isPlaceholderSecret('change-me-to-a-long-random-string-of-48-chars')).toBe(true);
    expect(isPlaceholderSecret('  CHANGE-ME-identity-event-secret-000000000')).toBe(true);
    expect(isPlaceholderSecret('dev-only-event-secret-not-for-production-use-0001')).toBe(true);
    expect(isPlaceholderSecret(ID)).toBe(false);
  });
});

describe('resolveEventVerifyKeys', () => {
  it('uses the explicit keys when given', () => {
    expect(
      resolveEventVerifyKeys({
        nodeEnv: 'development',
        keys: { identity: [ID] },
        legacySecret: GR,
        sources: ['identity'],
      }),
    ).toEqual({ keys: { identity: [ID] }, legacy: false });
  });

  it('outside production falls back to the one shared secret for every source (old setups keep working)', () => {
    expect(
      resolveEventVerifyKeys({
        nodeEnv: 'development',
        keys: {},
        legacySecret: GR,
        sources: ['identity', 'groups'],
      }),
    ).toEqual({ keys: { identity: [GR], groups: [GR] }, legacy: true });
  });

  it('never falls back in production', () => {
    expect(
      resolveEventVerifyKeys({
        nodeEnv: 'production',
        keys: {},
        legacySecret: GR,
        sources: ['identity'],
      }),
    ).toEqual({ keys: {}, legacy: false });
  });
});

describe('eventKeyIssues (production checks)', () => {
  const ok = {
    nodeEnv: 'production' as const,
    signingSecret: GR,
    verifyKeys: { identity: [ID] },
    requiredSources: ['identity'],
  };

  it('accepts distinct, real keys', () => {
    expect(eventKeyIssues(ok)).toEqual([]);
  });

  it('requires a verify key for every producer the service consumes', () => {
    expect(eventKeyIssues({ ...ok, verifyKeys: {} })).toEqual([
      { path: 'EVENT_VERIFY_KEYS', message: expect.stringMatching(/identity/) },
    ]);
  });

  it('refuses placeholder keys', () => {
    expect(
      eventKeyIssues({
        ...ok,
        verifyKeys: { identity: ['change-me-identity-event-secret-1234567'] },
      }),
    ).toEqual([{ path: 'EVENT_VERIFY_KEYS', message: expect.stringMatching(/placeholder/) }]);
    expect(
      eventKeyIssues({ ...ok, signingSecret: 'change-me-groups-event-secret-123456789' }),
    ).toEqual([{ path: 'EVENT_SIGNING_SECRET', message: expect.stringMatching(/placeholder/) }]);
  });

  it('refuses one key shared by two producers, or our own signing key as another producer key', () => {
    expect(
      eventKeyIssues({
        ...ok,
        signingSecret: undefined,
        verifyKeys: { identity: [ID], groups: [ID] },
        requiredSources: ['identity', 'groups'],
      }),
    ).toEqual([{ path: 'EVENT_VERIFY_KEYS', message: expect.stringMatching(/identity.*groups/) }]);
    expect(eventKeyIssues({ ...ok, verifyKeys: { identity: [GR] } })).toEqual([
      { path: 'EVENT_SIGNING_SECRET', message: expect.stringMatching(/identity/) },
    ]);
  });

  it('checks nothing outside production', () => {
    expect(
      eventKeyIssues({
        ...ok,
        nodeEnv: 'development',
        signingSecret: 'dev-only-event-secret-not-for-production-use-0001',
        verifyKeys: {},
      }),
    ).toEqual([]);
  });
});
