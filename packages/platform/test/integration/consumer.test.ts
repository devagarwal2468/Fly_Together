import { describe, expect, it, afterEach } from 'vitest';
import { createHttpServer } from '../../src/http';
import { registerEventConsumer } from '../../src/consumer';
import { processedEvents } from '../../src/outbox';
import { signPayload } from '../../src/signing';
import { createTestDb, silentLogger } from '../../src/testing';

const SECRET = 'y'.repeat(32);
const closers: Array<() => Promise<unknown>> = [];
afterEach(async () => {
  while (closers.length) await closers.pop()!();
});

async function build() {
  const { db, close } = await createTestDb({ processed_events: processedEvents });
  closers.push(close);
  const handled: string[] = [];
  const app = await createHttpServer({
    serviceName: 't',
    logger: silentLogger(),
    readinessCheck: async () => true,
  });
  registerEventConsumer(app, { db, secret: SECRET, handle: async (e) => void handled.push(e.id) });
  await app.ready();
  closers.push(() => app.close());
  return { app, handled };
}

const post = (body: string, sig = signPayload(SECRET, body)) => ({
  method: 'POST' as const,
  url: '/internal/events',
  headers: { 'content-type': 'application/json', 'x-ft-signature': sig },
  payload: body,
});

describe('registerEventConsumer', () => {
  const event = JSON.stringify({
    id: '7f1c0e1e-2b8a-4c55-9d61-3f0d3b8f2a10',
    type: 'user.registered',
    occurredAt: '2026-12-12T10:00:00.000Z',
    source: 'identity',
    payload: { userId: 'u1', name: 'A', recipientUserIds: ['u1'] },
  });

  it('handles a signed event once and reports duplicates', async () => {
    const { app, handled } = await build();
    expect((await app.inject(post(event))).json()).toEqual({ ok: true, duplicate: false });
    expect((await app.inject(post(event))).json()).toEqual({ ok: true, duplicate: true });
    expect(handled).toHaveLength(1);
  });

  it('rejects unsigned events with 401', async () => {
    const { app } = await build();
    expect((await app.inject(post(event, 't=1,v1=00'))).statusCode).toBe(401);
  });

  it('answers 400 (not 500) for signed but malformed JSON', async () => {
    const { app } = await build();
    const res = await app.inject(post('{"id": oops'));
    expect(res.statusCode).toBe(400);
    expect(res.json().error.code).toBe('VALIDATION_FAILED');
  });
});
