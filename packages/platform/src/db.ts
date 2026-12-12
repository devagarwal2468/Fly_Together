import path from 'node:path';
import { mkdirSync } from 'node:fs';
import type { PgDatabase, PgQueryResultHKT } from 'drizzle-orm/pg-core';
import { sql } from 'drizzle-orm';

// eslint-disable-next-line @typescript-eslint/no-explicit-any
export type Database = PgDatabase<PgQueryResultHKT, any>;
export type Tx = Parameters<Parameters<Database['transaction']>[0]>[0];
/** Something that can run queries: the database or an open transaction. */
export type Executor = Database | Tx;

export interface DatabaseHandle {
  db: Database;
  kind: 'postgres' | 'pglite';
  migrate(migrationsFolder: string): Promise<void>;
  ping(): Promise<boolean>;
  close(): Promise<void>;
}

/**
 * Opens the service database. Production and staging use real PostgreSQL (DATABASE_URL);
 * local development without Postgres uses PGlite, an embedded build of PostgreSQL, so SQL
 * semantics (constraints, transactions, row locks) stay identical.
 */
export async function openDatabase(opts: {
  databaseUrl?: string;
  pgliteDir?: string;
  serviceName: string;
  poolMax?: number;
}): Promise<DatabaseHandle> {
  if (opts.databaseUrl) {
    const { default: pg } = await import('pg');
    const { drizzle } = await import('drizzle-orm/node-postgres');
    const { migrate } = await import('drizzle-orm/node-postgres/migrator');
    const pool = new pg.Pool({ connectionString: opts.databaseUrl, max: opts.poolMax ?? 10 });
    const db = drizzle(pool) as unknown as Database;
    return {
      db,
      kind: 'postgres',
      migrate: (folder) => migrate(drizzle(pool), { migrationsFolder: folder }),
      ping: async () => (await pool.query('select 1')).rowCount === 1,
      close: () => pool.end(),
    };
  }
  const { PGlite } = await import('@electric-sql/pglite');
  const { drizzle } = await import('drizzle-orm/pglite');
  const { migrate } = await import('drizzle-orm/pglite/migrator');
  let dataDir = 'memory://';
  if (opts.pgliteDir && opts.pgliteDir !== 'memory://') {
    dataDir = path.resolve(opts.pgliteDir, opts.serviceName);
    mkdirSync(dataDir, { recursive: true });
  }
  const client = await PGlite.create(dataDir);
  const db = drizzle(client) as unknown as Database;
  return {
    db,
    kind: 'pglite',
    migrate: (folder) => migrate(drizzle(client), { migrationsFolder: folder }),
    ping: async () => {
      await db.execute(sql`select 1`);
      return true;
    },
    close: () => client.close(),
  };
}

/** Rows from db.execute(), normalised across drivers. */
export function rowsOf<T>(result: unknown): T[] {
  return ((result as { rows?: T[] }).rows ?? []) as T[];
}
