import { randomUUID } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import pg from 'pg';
import { afterEach, describe, expect, it } from 'vitest';
import { openDatabase, type DatabaseHandle } from '../../src/db';

// Real PostgreSQL only (CI service container): PGlite is one in-process connection, so
// replicas racing each other cannot happen there.
const adminUrl = process.env.TEST_DATABASE_URL;
const MIGRATIONS = fileURLToPath(new URL('../../../../services/groups/drizzle', import.meta.url));
const journal = JSON.parse(readFileSync(`${MIGRATIONS}/meta/_journal.json`, 'utf8')) as {
  entries: unknown[];
};

const closers: Array<() => Promise<unknown>> = [];
afterEach(async () => {
  while (closers.length) await closers.pop()!();
});

async function admin<T>(fn: (c: pg.Client) => Promise<T>): Promise<T> {
  const c = new pg.Client({ connectionString: adminUrl });
  await c.connect();
  try {
    return await fn(c);
  } finally {
    await c.end();
  }
}

describe.skipIf(!adminUrl)('migrations on real PostgreSQL', () => {
  it('four replicas starting at once apply every migration exactly once', async () => {
    const name = `ft_test_${randomUUID().replace(/-/g, '')}`;
    await admin((c) => c.query(`create database "${name}"`));
    closers.push(() => admin((c) => c.query(`drop database if exists "${name}" with (force)`)));
    const url = new URL(adminUrl!);
    url.pathname = `/${name}`;

    const replicas: DatabaseHandle[] = [];
    for (let i = 0; i < 4; i++) {
      const h = await openDatabase({
        serviceName: 'groups',
        databaseUrl: url.toString(),
        poolMax: 2,
      });
      closers.push(() => h.close());
      replicas.push(h);
    }
    await Promise.all(replicas.map((h) => h.migrate(MIGRATIONS)));

    const check = new pg.Client({ connectionString: url.toString() });
    await check.connect();
    closers.push(() => check.end());
    const applied = await check.query(
      'select count(*)::int as n from drizzle.__drizzle_migrations',
    );
    expect(applied.rows[0].n).toBe(journal.entries.length);
    const table = await check.query("select to_regclass('public.travel_groups') as t");
    expect(table.rows[0].t).toBe('travel_groups');
  });
});
