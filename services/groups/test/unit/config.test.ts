import { describe, expect, it } from 'vitest';
import { createEventKeyPair } from '@ft/platform/testing';
import { DEFAULT_RULES, loadGroupsConfig, rulesFromConfig } from '../../src/config';

const IDENTITY = createEventKeyPair();
const IDENTITY_NEXT = createEventKeyPair();
const GROUPS = createEventKeyPair();
const base = { JWKS_URL: 'http://localhost:4001/.well-known/jwks.json' };

describe('groups config', () => {
  it('applies the documented defaults', () => {
    const c = loadGroupsConfig(base);
    expect(c).toMatchObject({
      SERVICE_NAME: 'groups',
      PORT: 4002,
      EVENT_SUBSCRIBERS: [],
      PLATFORM_FEE_PER_SEAT_PAISE: 19_900,
      FEE_TAX_BPS: 0,
      DEFAULT_MIN_GROUP_SIZE: 10,
      DEFAULT_TARGET_SIZE: 40,
      BOOKING_DEADLINE_DAYS_BEFORE: 21,
      MAX_BOOKING_HORIZON_DAYS: 330,
      MATCH_TOLERANCE_DAYS: 0,
      MAX_ACTIVE_GROUPS_PER_USER: 3,
      MAX_SEATS_PER_MEMBER: 6,
      MAX_MEMBER_SHARE_BPS: 2500,
      REJOIN_COOLDOWN_HOURS: 24,
    });
  });

  it('F6: requires phone verification by default; false is allowed outside production only', () => {
    expect(rulesFromConfig(loadGroupsConfig(base)).requirePhoneVerification).toBe(true);
    expect(DEFAULT_RULES.requirePhoneVerification).toBe(true);
    expect(
      rulesFromConfig(loadGroupsConfig({ ...base, REQUIRE_PHONE_VERIFICATION: 'false' }))
        .requirePhoneVerification,
    ).toBe(false);
    expect(() => loadGroupsConfig({ ...base, REQUIRE_PHONE_VERIFICATION: 'no' })).toThrow(
      /REQUIRE_PHONE_VERIFICATION/,
    );
    const prod = {
      ...base,
      NODE_ENV: 'production',
      DATABASE_URL: 'postgres://u:p@db:5432/groups',
      // Production also needs Ed25519 event keys (F9); unrelated to F6, but required to load.
      EVENT_SIGNING_KEY: GROUPS.privateKeyEnv,
      EVENT_VERIFY_KEYS: `identity:${IDENTITY.publicKeyEnv}`,
    };
    expect(rulesFromConfig(loadGroupsConfig(prod)).requirePhoneVerification).toBe(true);
    expect(() => loadGroupsConfig({ ...prod, REQUIRE_PHONE_VERIFICATION: 'false' })).toThrow(
      /REQUIRE_PHONE_VERIFICATION/,
    );
  });

  it('maps REJOIN_COOLDOWN_HOURS into the rules (0 allowed, at most 30 days)', () => {
    expect(
      rulesFromConfig(loadGroupsConfig({ ...base, REJOIN_COOLDOWN_HOURS: '0' })),
    ).toMatchObject({ rejoinCooldownHours: 0 });
    expect(DEFAULT_RULES.rejoinCooldownHours).toBe(24);
    expect(() => loadGroupsConfig({ ...base, REJOIN_COOLDOWN_HOURS: '721' })).toThrow(
      /REJOIN_COOLDOWN_HOURS/,
    );
  });

  it('maps the anti-squatting limits into the rules and bounds them', () => {
    const rules = rulesFromConfig(
      loadGroupsConfig({
        ...base,
        MAX_ACTIVE_GROUPS_PER_USER: '5',
        MAX_SEATS_PER_MEMBER: '4',
        MAX_MEMBER_SHARE_BPS: '5000',
      }),
    );
    expect(rules).toMatchObject({
      maxActiveGroupsPerUser: 5,
      maxSeatsPerMember: 4,
      maxMemberShareBps: 5000,
    });
    expect(DEFAULT_RULES).toMatchObject({
      maxActiveGroupsPerUser: 3,
      maxSeatsPerMember: 6,
      maxMemberShareBps: 2500,
    });
    expect(() => loadGroupsConfig({ ...base, MAX_SEATS_PER_MEMBER: '10' })).toThrow(
      /MAX_SEATS_PER_MEMBER/,
    );
    expect(() => loadGroupsConfig({ ...base, MAX_MEMBER_SHARE_BPS: '0' })).toThrow(
      /MAX_MEMBER_SHARE_BPS/,
    );
  });

  it('parses subscribers as a comma-separated list', () => {
    const c = loadGroupsConfig({
      ...base,
      EVENT_SIGNING_KEY: GROUPS.privateKeyEnv,
      EVENT_SUBSCRIBERS: 'http://a/internal/events, http://b/internal/events',
    });
    expect(c.EVENT_SUBSCRIBERS).toEqual(['http://a/internal/events', 'http://b/internal/events']);
  });

  it('requires a JWKS url', () => {
    expect(() => loadGroupsConfig({})).toThrow(/JWKS_URL/);
  });

  it('rejects a minimum group size above the target size', () => {
    expect(() =>
      loadGroupsConfig({ ...base, DEFAULT_MIN_GROUP_SIZE: '50', DEFAULT_TARGET_SIZE: '40' }),
    ).toThrow(/DEFAULT_MIN_GROUP_SIZE/);
  });

  it('requires the booking deadline to be at least one day before travel', () => {
    expect(() => loadGroupsConfig({ ...base, BOOKING_DEADLINE_DAYS_BEFORE: '0' })).toThrow(
      /BOOKING_DEADLINE_DAYS_BEFORE/,
    );
  });

  // F9: groups signs with its own Ed25519 private key and holds only identity's public key.
  describe('event keys', () => {
    const prod = {
      ...base,
      NODE_ENV: 'production',
      DATABASE_URL: 'postgres://u:p@db:5432/groups',
      EVENT_SIGNING_KEY: GROUPS.privateKeyEnv,
      EVENT_VERIFY_KEYS: `identity:${IDENTITY.publicKeyEnv}`,
    };

    it('parses the private key and EVENT_VERIFY_KEYS (two public keys per source for rotation)', () => {
      const c = loadGroupsConfig({
        ...base,
        EVENT_SIGNING_KEY: GROUPS.privateKeyEnv,
        EVENT_VERIFY_KEYS: `identity:${IDENTITY.publicKeyEnv},identity:${IDENTITY_NEXT.publicKeyEnv}`,
      });
      expect(c.EVENT_SIGNING_KEY?.equals(GROUPS.privateKey)).toBe(true);
      expect(c.EVENT_VERIFY_KEYS.identity?.map((k) => k.equals(IDENTITY.publicKey))).toEqual([
        true,
        false,
      ]);
      expect(loadGroupsConfig(base).EVENT_VERIFY_KEYS).toEqual({});
      expect(() => loadGroupsConfig({ ...base, EVENT_VERIFY_KEYS: 'identity:short' })).toThrow(
        /EVENT_VERIFY_KEYS/,
      );
    });

    it('needs no key in development until it delivers events', () => {
      expect(loadGroupsConfig(base).EVENT_SIGNING_KEY).toBeUndefined();
      expect(() =>
        loadGroupsConfig({ ...base, EVENT_SUBSCRIBERS: 'http://n/internal/events' }),
      ).toThrow(/EVENT_SIGNING_KEY/);
    });

    it('accepts distinct real keys in production', () => {
      const c = loadGroupsConfig(prod);
      expect(c.EVENT_VERIFY_KEYS.identity?.[0]?.equals(IDENTITY.publicKey)).toBe(true);
    });

    it.each([
      ['no private key', { EVENT_SIGNING_KEY: undefined }, /EVENT_SIGNING_KEY.*required/],
      ['no key for identity', { EVENT_VERIFY_KEYS: undefined }, /EVENT_VERIFY_KEYS/],
      [
        "identity's private key instead of its public key",
        { EVENT_VERIFY_KEYS: `identity:${IDENTITY.privateKeyEnv}` },
        /EVENT_VERIFY_KEYS.*not a private key/,
      ],
      [
        'a public key that is not Ed25519 SPKI',
        { EVENT_VERIFY_KEYS: `identity:${'A'.repeat(60)}` },
        /EVENT_VERIFY_KEYS.*Ed25519 public key/,
      ],
      [
        'a public key as the signing key',
        { EVENT_SIGNING_KEY: GROUPS.publicKeyEnv },
        /EVENT_SIGNING_KEY.*Ed25519 private key/,
      ],
      [
        "its own key pair listed as identity's",
        { EVENT_VERIFY_KEYS: `identity:${GROUPS.publicKeyEnv}` },
        /EVENT_SIGNING_KEY.*identity/,
      ],
    ])('refuses %s in production', (_label, patch, message) => {
      expect(() => loadGroupsConfig({ ...prod, ...patch })).toThrow(message);
    });

    it('refuses the .env.example placeholders, naming them', () => {
      expect(() =>
        loadGroupsConfig({
          ...prod,
          EVENT_SIGNING_KEY: 'change-me-groups-event-private-key',
          EVENT_VERIFY_KEYS: 'identity:change-me-identity-event-public-key',
        }),
      ).toThrow(
        /EVENT_SIGNING_KEY: is a placeholder[\s\S]*EVENT_VERIFY_KEYS: identity: is a placeholder/,
      );
    });
  });

  // F15: retention of consumer dedupe rows and dead letters.
  it('defaults PROCESSED_EVENTS_RETENTION_DAYS to 35 and DEAD_LETTER_RETENTION_DAYS to 30', () => {
    const c = loadGroupsConfig(base);
    expect(c.PROCESSED_EVENTS_RETENTION_DAYS).toBe(35);
    expect(c.DEAD_LETTER_RETENTION_DAYS).toBe(30);
    // Dedupe must outlive the ~69-minute automatic redelivery window: at least 2 days.
    expect(() => loadGroupsConfig({ ...base, PROCESSED_EVENTS_RETENTION_DAYS: '1' })).toThrow(
      /PROCESSED_EVENTS_RETENTION_DAYS/,
    );
    expect(() => loadGroupsConfig({ ...base, DEAD_LETTER_RETENTION_DAYS: '0' })).toThrow(
      /DEAD_LETTER_RETENTION_DAYS/,
    );
  });
});
