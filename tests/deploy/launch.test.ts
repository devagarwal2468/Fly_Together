import { describe, expect, it } from 'vitest';
import { loadGatewayConfig } from '../../services/gateway/src/config';
import { loadGroupsConfig } from '../../services/groups/src/config';
import { loadIdentityConfig } from '../../services/identity/src/config';
import { loadNotificationsConfig } from '../../services/notifications/src/config';
import { loadFlightsConfig } from '../../services/flights/src/config';
// @ts-expect-error plain ESM launcher without type declarations
import * as launcher from '../../deploy/render/launch.mjs';

interface Launcher {
  deriveSecrets(master: string): Record<string, string>;
  databaseUrl(server: string, db: string): string;
  serviceEnvs(
    env: Record<string, string>,
  ): Record<
    'identity' | 'groups' | 'notifications' | 'flights' | 'gateway',
    Record<string, string>
  >;
}
const { deriveSecrets, databaseUrl, serviceEnvs } = launcher as Launcher;

const MASTER = 'a-random-master-secret-for-tests-0123456789';
const hostEnv = {
  NODE_ENV: 'production',
  FT_MASTER_SECRET: MASTER,
  DATABASE_URL:
    'postgresql://owner:pw@ep-example.aws.neon.tech/neondb?sslmode=require&channel_binding=require',
  PORT: '10000',
  PUBLIC_DEMO: 'true',
  ADMIN_EMAIL: 'ops@example.com',
  ADMIN_PASSWORD: 'a long admin password for the demo',
  CORS_ORIGINS: 'https://flytogether.vercel.app',
  EDGE_PROXY_SECRET: 'an-edge-secret-shared-with-the-web-app-0123',
};

describe('all-in-one launcher', () => {
  it('derives every secret from the master secret, stably and one per purpose', () => {
    const a = deriveSecrets(MASTER);
    expect(deriveSecrets(MASTER)).toEqual(a);
    expect(deriveSecrets(`${MASTER}x`).jwtPrivateKeyPem).not.toBe(a.jwtPrivateKeyPem);
    const values = Object.values(a);
    expect(new Set(values).size).toBe(values.length);
    expect(a.jwtPrivateKeyPem).toMatch(/^-----BEGIN PRIVATE KEY-----/);
  });

  it('refuses a short master secret', () => {
    expect(() => deriveSecrets('short')).toThrow(/FT_MASTER_SECRET/);
  });

  it('gives each service its own database on the server and drops channel_binding', () => {
    expect(databaseUrl(hostEnv.DATABASE_URL, 'ft_groups')).toBe(
      'postgresql://owner:pw@ep-example.aws.neon.tech/ft_groups?sslmode=require',
    );
    expect(() => databaseUrl('mysql://x@y/z', 'ft_groups')).toThrow(/postgres/);
  });

  it("produces settings each service's own production config accepts", () => {
    const envs = serviceEnvs(hostEnv);
    const identity = loadIdentityConfig(envs.identity);
    expect(identity.PUBLIC_DEMO).toBe(true);
    // no SMS on a demo, and the seed verifies 50 numbers from loopback
    expect(identity.PHONE_OTP_MAX_SENDS_PER_IP_PER_DAY).toBe(1000);
    expect(
      loadIdentityConfig(serviceEnvs({ ...hostEnv, PUBLIC_DEMO: 'false' }).identity)
        .PHONE_OTP_MAX_SENDS_PER_IP_PER_DAY,
    ).toBe(30);
    expect(identity.TRUST_PROXY).toBe(true);
    expect(identity.HOST).toBe('127.0.0.1');
    expect(identity.DATABASE_URL).toContain('/ft_identity?');
    expect(loadGroupsConfig(envs.groups).DATABASE_URL).toContain('/ft_groups?');
    expect(loadNotificationsConfig(envs.notifications).DATABASE_URL).toContain(
      '/ft_notifications?',
    );
    const flights = loadFlightsConfig(envs.flights);
    expect(flights).toMatchObject({ HOST: '127.0.0.1', PORT: 14004 });
    const gateway = loadGatewayConfig(envs.gateway);
    expect(gateway.FLIGHTS_URL).toBe('http://127.0.0.1:14004');
    expect(gateway.HOST).toBe('0.0.0.0');
    expect(gateway.PORT).toBe(10000);
    expect(gateway.EDGE_PROXY_SECRET).toBe(hostEnv.EDGE_PROXY_SECRET);
  });

  it('hands each service only what it needs (no master secret, no other service secrets)', () => {
    const envs = serviceEnvs(hostEnv);
    for (const env of Object.values(envs)) {
      expect(env).not.toHaveProperty('FT_MASTER_SECRET');
      expect(Object.values(env).join('\n')).not.toContain(hostEnv.DATABASE_URL);
    }
    expect(envs.gateway).not.toHaveProperty('JWT_PRIVATE_KEY');
    expect(envs.gateway).not.toHaveProperty('DATABASE_URL');
    expect(envs.gateway).not.toHaveProperty('ADMIN_PASSWORD');
    expect(envs.notifications).not.toHaveProperty('EVENT_SIGNING_KEY');
    expect(envs.groups).not.toHaveProperty('JWT_PRIVATE_KEY');
    expect(envs.groups).not.toHaveProperty('IDENTITY_HASH_SECRET');
    expect(envs.identity).not.toHaveProperty('EDGE_PROXY_SECRET');
    expect(envs.identity.ADMIN_PASSWORD).toBe(hostEnv.ADMIN_PASSWORD);
    // Flights holds public reference data and, when set, only the fare-source key: no platform
    // keys, no database, no admin account. Other services never get the fare-source key.
    expect(Object.keys(envs.flights).filter((k) => /KEY|SECRET|DATABASE|PASSWORD/.test(k))).toEqual(
      [],
    );
    const withFares = serviceEnvs({ ...hostEnv, SERPAPI_API_KEY: 'a'.repeat(64) });
    expect(
      Object.keys(withFares.flights).filter((k) => /KEY|SECRET|DATABASE|PASSWORD/.test(k)),
    ).toEqual(['SERPAPI_API_KEY']);
    for (const name of ['identity', 'groups', 'notifications', 'gateway'] as const)
      expect(withFares[name]).not.toHaveProperty('SERPAPI_API_KEY');
    expect(loadFlightsConfig(withFares.flights).SERPAPI_API_KEY).toBe('a'.repeat(64));
  });

  it('gives local runs without DATABASE_URL one PGlite folder per service', () => {
    const { DATABASE_URL: _omit, ...rest } = hostEnv;
    const envs = serviceEnvs({ ...rest, NODE_ENV: 'development' });
    expect(envs.identity.PGLITE_DIR).toBe('.data-all-in-one/identity');
    expect(envs.groups.PGLITE_DIR).toBe('.data-all-in-one/groups');
  });
});
