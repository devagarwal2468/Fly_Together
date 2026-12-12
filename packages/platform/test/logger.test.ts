import { Writable } from 'node:stream';
import { afterEach, describe, expect, it } from 'vitest';
import { DrizzleQueryError } from 'drizzle-orm';
import { pino } from 'pino';
import { createHttpServer } from '../src/http';
import { createLogger, serializeError, type Logger } from '../src/logger';

// F4: drizzle's DrizzleQueryError message is "Failed query: <sql>\nparams: <values>", and the
// pg driver error in `cause` carries a `detail` with the conflicting value. Neither may reach logs.
const EMAIL = 'priya.private@example.com';
const PHONE = '+919811122233';
const NAME = 'Priya Secretname';
const HASH = '$argon2id$v=19$m=19456,t=2,p=1$fUT1c2FsdHNhbHQ$aGFzaGhhc2hoYXNo';

function drizzleLikeError() {
  const cause = Object.assign(
    new Error('duplicate key value violates unique constraint "users_phone_unique"'),
    {
      name: 'error',
      code: '23505',
      constraint: 'users_phone_unique',
      detail: `Key (phone)=(${PHONE}) already exists.`,
      table: 'users',
      query: `insert into "users" values ('${EMAIL}')`,
      params: [EMAIL, NAME, PHONE, HASH],
    },
  );
  return new DrizzleQueryError(
    'insert into "users" ("email", "name", "phone", "password_hash") values ($1, $2, $3, $4)',
    [EMAIL, NAME, PHONE, HASH],
    cause,
  );
}

function capture() {
  const lines: string[] = [];
  const destination = new Writable({
    write(chunk: Buffer, _enc, done) {
      lines.push(chunk.toString());
      done();
    },
  });
  return { lines, destination };
}

function expectNoPii(text: string) {
  for (const secret of [EMAIL, PHONE, NAME, HASH, 'params:', 'insert into']) {
    expect(text).not.toContain(secret);
  }
}

describe('error serializer', () => {
  it('createLogger logs a DrizzleQueryError without query, params or values', () => {
    const { lines, destination } = capture();
    const logger = createLogger({ service: 't', destination });
    logger.error({ err: drizzleLikeError() }, 'unhandled error');
    expect(lines).toHaveLength(1);
    expectNoPii(lines[0]!);
    const { err } = JSON.parse(lines[0]!) as { err: Record<string, unknown> };
    // What is useful for debugging survives.
    expect(err).toMatchObject({ type: 'DrizzleQueryError', message: 'Failed query' });
    expect(err.cause).toMatchObject({ code: '23505', constraint: 'users_phone_unique' });
    expect(String(err.stack)).toMatch(/^DrizzleQueryError: Failed query\n\s+at /);
  });

  it('keeps ordinary errors readable', () => {
    const e = Object.assign(new Error('connection terminated'), { code: 'ECONNRESET' });
    expect(serializeError(e)).toMatchObject({
      type: 'Error',
      message: 'connection terminated',
      code: 'ECONNRESET',
    });
  });

  it('is idempotent on already serialised errors', () => {
    const once = serializeError(drizzleLikeError());
    expect(serializeError(once)).toEqual(once);
  });
});

describe('createHttpServer error logging', () => {
  let app: Awaited<ReturnType<typeof createHttpServer>> | undefined;
  afterEach(async () => app?.close());

  it.each([
    ['createLogger', (d: Writable) => createLogger({ service: 't', destination: d })],
    // A plain pino logger has no custom serializer: the server must sanitise by itself.
    ['a plain pino logger', (d: Writable) => pino(d) as Logger],
  ])('logs an unexpected DB error without PII (%s)', async (_label, make) => {
    const { lines, destination } = capture();
    app = await createHttpServer({
      serviceName: 't',
      logger: make(destination),
      readinessCheck: async () => true,
    });
    app.get('/register', async () => {
      throw drizzleLikeError();
    });
    const res = await app.inject('/register');
    expect(res.statusCode).toBe(500);
    const errorLines = lines.filter((l) => l.includes('unhandled error'));
    expect(errorLines).toHaveLength(1);
    expectNoPii(lines.join('\n'));
    expect(errorLines[0]).toContain('users_phone_unique');
  });
});
