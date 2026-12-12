import { generateKeyPairSync, randomUUID, type KeyObject } from 'node:crypto';
import { pino } from 'pino';
import type { Logger } from './logger';
import { openDatabase, type Database } from './db';
import { encodeEventKey } from './event-keys';

export function silentLogger(): Logger {
  return pino({ level: 'silent' });
}

/** A fresh Ed25519 event key pair, as KeyObjects and in the one-line env encoding. */
export function createEventKeyPair(): {
  privateKey: KeyObject;
  publicKey: KeyObject;
  /** EVENT_SIGNING_KEY value (base64 PKCS8 DER). */
  privateKeyEnv: string;
  /** EVENT_VERIFY_KEYS value after `source:` (base64 SPKI DER). */
  publicKeyEnv: string;
} {
  const { privateKey, publicKey } = generateKeyPairSync('ed25519');
  return {
    privateKey,
    publicKey,
    privateKeyEnv: encodeEventKey(privateKey),
    publicKeyEnv: encodeEventKey(publicKey),
  };
}

/**
 * In-memory PostgreSQL (PGlite) for tests. Pass migrationsFolder to apply real migrations;
 * otherwise the given drizzle tables are created with drizzle-kit's push.
 */
export async function createTestDb(
  schema: Record<string, unknown>,
  opts: { migrationsFolder?: string } = {},
): Promise<{ db: Database; close: () => Promise<void>; kind: 'postgres' | 'pglite' }> {
  const adminUrl = process.env.TEST_DATABASE_URL;
  let dropDatabase: (() => Promise<void>) | undefined;
  let handle;
  if (adminUrl) {
    // Real PostgreSQL (CI service container): one throwaway database per test db,
    // so concurrency and locking behave exactly like production.
    const { default: pg } = await import('pg');
    const name = `ft_test_${randomUUID().replace(/-/g, '')}`;
    const admin = new pg.Client({ connectionString: adminUrl });
    await admin.connect();
    await admin.query(`create database "${name}"`);
    await admin.end();
    const url = new URL(adminUrl);
    url.pathname = `/${name}`;
    handle = await openDatabase({ serviceName: 'test', databaseUrl: url.toString(), poolMax: 20 });
    dropDatabase = async () => {
      const c = new pg.Client({ connectionString: adminUrl });
      await c.connect();
      await c.query(`drop database if exists "${name}" with (force)`);
      await c.end();
    };
  } else {
    handle = await openDatabase({ serviceName: 'test', pgliteDir: 'memory://' });
  }
  if (opts.migrationsFolder) {
    await handle.migrate(opts.migrationsFolder);
  } else {
    const { pushSchema } = await import('drizzle-kit/api');
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const { apply } = await pushSchema(schema, handle.db as any);
    await apply();
  }
  const close = async () => {
    await handle.close();
    await dropDatabase?.();
  };
  return { db: handle.db, close, kind: handle.kind };
}
