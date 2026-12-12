import { describe, expect, it, afterEach } from 'vitest';
import { z } from 'zod';
import { createHttpServer } from '../src/http';
import { AppError, NotFoundError, BusinessRuleError } from '../src/errors';
import { silentLogger } from '../src/testing';

let app: Awaited<ReturnType<typeof createHttpServer>> | undefined;
afterEach(async () => app?.close());

async function build() {
  app = await createHttpServer({
    serviceName: 'test',
    logger: silentLogger(),
    readinessCheck: async () => true,
  });
  app.get('/zod', async () => z.object({ a: z.string() }).parse({}));
  app.get('/missing', async () => {
    throw new NotFoundError('Group not found');
  });
  app.get('/rule', async () => {
    throw new BusinessRuleError('GROUP_FULL', 'This group is full');
  });
  app.get('/boom', async () => {
    throw new Error('database password is hunter2');
  });
  app.get('/teapot', async () => {
    throw new AppError(418, 'CONFLICT', 'nope');
  });
  await app.ready();
  return app;
}

describe('createHttpServer', () => {
  it('serves liveness and readiness', async () => {
    const a = await build();
    expect((await a.inject('/health/live')).json()).toEqual({ status: 'ok', service: 'test' });
    expect((await a.inject('/health/ready')).statusCode).toBe(200);
  });

  it('maps zod errors to 400 VALIDATION_FAILED', async () => {
    const res = await (await build()).inject('/zod');
    expect(res.statusCode).toBe(400);
    expect(res.json().error.code).toBe('VALIDATION_FAILED');
    expect(res.json().error.details).toBeDefined();
  });

  it('maps domain errors with reason codes', async () => {
    const a = await build();
    expect((await a.inject('/missing')).statusCode).toBe(404);
    const rule = await a.inject('/rule');
    expect(rule.statusCode).toBe(422);
    expect(rule.json().error).toMatchObject({ code: 'BUSINESS_RULE', reason: 'GROUP_FULL' });
  });

  it('never leaks internal error messages', async () => {
    const res = await (await build()).inject('/boom');
    expect(res.statusCode).toBe(500);
    expect(res.body).not.toContain('hunter2');
    expect(res.json().error.code).toBe('INTERNAL');
  });

  it('returns JSON 404 for unknown routes', async () => {
    const res = await (await build()).inject('/nope');
    expect(res.statusCode).toBe(404);
    expect(res.json().error.code).toBe('NOT_FOUND');
  });

  it('propagates a safe incoming request id and generates one otherwise', async () => {
    const a = await build();
    const withId = await a.inject({ url: '/health/live', headers: { 'x-request-id': 'abc-123' } });
    expect(withId.headers['x-request-id']).toBe('abc-123');
    const evil = await a.inject({
      url: '/health/live',
      headers: { 'x-request-id': 'x'.repeat(500) },
    });
    expect(evil.headers['x-request-id']).not.toBe('x'.repeat(500));
    expect(String(evil.headers['x-request-id'])).toMatch(/^[0-9a-f-]{36}$/);
  });

  it('sets security headers', async () => {
    const res = await (await build()).inject('/health/live');
    expect(res.headers['x-content-type-options']).toBe('nosniff');
  });

  it('reports not-ready when the readiness check fails', async () => {
    app = await createHttpServer({
      serviceName: 't',
      logger: silentLogger(),
      readinessCheck: async () => false,
    });
    expect((await app.inject('/health/ready')).statusCode).toBe(503);
  });
});
