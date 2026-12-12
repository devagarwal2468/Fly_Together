import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { sql } from 'drizzle-orm';
import { processedEvents, purgeProcessedEvents, rowsOf } from '@ft/platform';
import { postEvent, quoteAdded, setupApp } from './helpers';

// F15: processed_events (consumer dedupe) is purged after the retention period, on the real
// migrated schema, and the purge has an index to use.
describe('processed_events retention (migrated schema)', () => {
  let ctx: Awaited<ReturnType<typeof setupApp>>;
  beforeAll(async () => {
    ctx = await setupApp();
  });
  afterAll(async () => ctx.close());

  it('has an index on processed_at for the purge', async () => {
    const rows = rowsOf<{ indexname: string }>(
      await ctx.db.execute(
        sql`select indexname from pg_indexes where tablename = 'processed_events'`,
      ),
    );
    expect(rows.map((r) => r.indexname)).toContain('processed_events_processed_at_idx');
  });

  it('keeps recent dedupe rows and deletes old ones; an event redelivered within retention stays a duplicate', async () => {
    const ev = quoteAdded(['ret-1']);
    expect((await postEvent(ctx.app, ev)).json()).toEqual({ ok: true, duplicate: false });
    const now = Date.now();
    expect(await purgeProcessedEvents(ctx.db, new Date(now - 35 * 86_400_000))).toBe(0);
    expect((await postEvent(ctx.app, ev)).json()).toEqual({ ok: true, duplicate: true });
    // Age the row past the retention period: it goes.
    await ctx.db
      .update(processedEvents)
      .set({ processedAt: new Date(now - 36 * 86_400_000) })
      .where(sql`${processedEvents.eventId} = ${ev.id}`);
    expect(await purgeProcessedEvents(ctx.db, new Date(now - 35 * 86_400_000))).toBe(1);
  });
});
