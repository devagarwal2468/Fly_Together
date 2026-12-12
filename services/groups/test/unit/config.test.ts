import { describe, expect, it } from 'vitest';
import { DEFAULT_RULES, loadGroupsConfig, rulesFromConfig } from '../../src/config';

const base = {
  JWKS_URL: 'http://localhost:4001/.well-known/jwks.json',
  EVENT_SIGNING_SECRET: 's'.repeat(32),
};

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
      EVENT_SUBSCRIBERS: 'http://a/internal/events, http://b/internal/events',
    });
    expect(c.EVENT_SUBSCRIBERS).toEqual(['http://a/internal/events', 'http://b/internal/events']);
  });

  it('requires a JWKS url and a strong signing secret', () => {
    expect(() => loadGroupsConfig({})).toThrow(/JWKS_URL[\s\S]*EVENT_SIGNING_SECRET/);
    expect(() => loadGroupsConfig({ ...base, EVENT_SIGNING_SECRET: 'short' })).toThrow(
      /EVENT_SIGNING_SECRET/,
    );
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
});
