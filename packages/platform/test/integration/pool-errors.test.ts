import pg from 'pg';
import { sql } from 'drizzle-orm';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { rowsOf } from '../../src/db';
import { createTestDb } from '../../src/testing';

// Only meaningful against a real server (CI service container): PGlite has no sessions to kill.
const adminUrl = process.env.TEST_DATABASE_URL;

const closers: Array<() => Promise<unknown>> = [];
afterEach(async () => {
  while (closers.length) await closers.pop()!();
  vi.restoreAllMocks();
});

describe.skipIf(!adminUrl)('database pool on real PostgreSQL', () => {
  it('survives the server killing an idle connection and reconnects on the next query', async () => {
    const warnings: string[] = [];
    vi.spyOn(process, 'emitWarning').mockImplementation((w) => {
      warnings.push(String(w));
    });
    const { db, close } = await createTestDb({});
    closers.push(close);

    const pid = rowsOf<{ pid: number }>(await db.execute(sql`select pg_backend_pid() as pid`))[0]
      ?.pid;
    expect(pid).toBeTypeOf('number');
    // That connection is now idle in the pool. Kill it the way a restart or failover would.
    const admin = new pg.Client({ connectionString: adminUrl });
    await admin.connect();
    closers.push(() => admin.end());
    await admin.query('select pg_terminate_backend($1)', [pid]);

    await vi.waitFor(() => expect(warnings.join('\n')).toMatch(/idle database connection lost/), {
      timeout: 5_000,
    });
    const ok = rowsOf<{ ok: number }>(await db.execute(sql`select 1 as ok`))[0]?.ok;
    expect(ok).toBe(1);
  });
});
