import { mkdirSync, readFileSync, renameSync, writeFileSync } from 'node:fs';
import { dirname } from 'node:path';
import type { FareQuote } from './serpapi';

/** What survives a restart: today's search count and the cached answers (public fare data only). */
export interface FareSnapshot {
  /** IST day the count belongs to (YYYY-MM-DD). */
  day: string;
  usedToday: number;
  /** [route|date key, fetched at (ms), answer], oldest first. */
  entries: [string, number, FareQuote][];
}

export interface FareStore {
  load(): FareSnapshot | null;
  save(snapshot: FareSnapshot): void;
}

const isSnapshot = (x: unknown): x is FareSnapshot => {
  if (!x || typeof x !== 'object') return false;
  const s = x as Record<string, unknown>;
  return (
    typeof s.day === 'string' &&
    typeof s.usedToday === 'number' &&
    Array.isArray(s.entries) &&
    s.entries.every(
      (e) =>
        Array.isArray(e) &&
        typeof e[0] === 'string' &&
        typeof e[1] === 'number' &&
        !!e[2] &&
        typeof e[2] === 'object' &&
        Array.isArray((e[2] as FareQuote).offers),
    )
  );
};

/**
 * A JSON file, written atomically (temporary file, then rename), so a crash mid-write never leaves
 * a broken cache. A missing or damaged file just means starting empty: it is a cache, not a record.
 */
export function fileFareStore(path: string): FareStore {
  return {
    load() {
      try {
        const parsed: unknown = JSON.parse(readFileSync(path, 'utf8'));
        return isSnapshot(parsed) ? parsed : null;
      } catch {
        return null;
      }
    },
    save(snapshot) {
      mkdirSync(dirname(path), { recursive: true });
      const tmp = `${path}.${process.pid}.tmp`;
      writeFileSync(tmp, JSON.stringify(snapshot), { mode: 0o600 });
      renameSync(tmp, path);
    },
  };
}
