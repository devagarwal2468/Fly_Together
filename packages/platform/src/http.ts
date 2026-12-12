import Fastify, {
  type FastifyBaseLogger,
  type FastifyError,
  type FastifyInstance,
  type FastifyServerOptions,
} from 'fastify';
import helmet from '@fastify/helmet';
import { randomUUID } from 'node:crypto';
import { ZodError } from 'zod';
import type { ErrorResponse } from '@ft/contracts';
import { serializeError, type Logger } from './logger';
import { AppError } from './errors';

const SAFE_REQUEST_ID = /^[A-Za-z0-9._-]{1,64}$/;

export interface HttpServerOptions {
  serviceName: string;
  logger: Logger;
  /** Returns true when dependencies (database...) are reachable. */
  readinessCheck: () => Promise<boolean>;
  bodyLimitBytes?: number;
  trustProxy?: FastifyServerOptions['trustProxy'];
}

/**
 * Builds a Fastify instance with the conventions every service shares:
 * request ids, security headers, health endpoints, JSON error envelope, no stack-trace leaks.
 */
export async function createHttpServer(opts: HttpServerOptions): Promise<FastifyInstance> {
  const app = Fastify({
    loggerInstance: opts.logger as FastifyBaseLogger,
    bodyLimit: opts.bodyLimitBytes ?? 64 * 1024,
    trustProxy: opts.trustProxy ?? false,
    requestIdHeader: false,
    genReqId: (req) => {
      const incoming = req.headers['x-request-id'];
      return typeof incoming === 'string' && SAFE_REQUEST_ID.test(incoming)
        ? incoming
        : randomUUID();
    },
  });

  await app.register(helmet, { contentSecurityPolicy: false, global: true });

  app.addHook('onSend', async (req, reply) => {
    reply.header('x-request-id', req.id);
  });

  app.get('/health/live', async () => ({ status: 'ok', service: opts.serviceName }));
  app.get('/health/ready', async (_req, reply) => {
    let ok = false;
    try {
      ok = await opts.readinessCheck();
    } catch {
      ok = false;
    }
    return reply
      .code(ok ? 200 : 503)
      .send({ status: ok ? 'ready' : 'not-ready', service: opts.serviceName });
  });

  app.setNotFoundHandler((req, reply) => {
    const body: ErrorResponse = {
      error: { code: 'NOT_FOUND', message: 'Route not found', requestId: req.id },
    };
    return reply.code(404).send(body);
  });

  app.setErrorHandler((err: FastifyError | Error, req, reply) => {
    const requestId = req.id;
    if (err instanceof ZodError) {
      const body: ErrorResponse = {
        error: {
          code: 'VALIDATION_FAILED',
          message: 'Some fields are invalid',
          details: err.issues.map((i) => ({ path: i.path.join('.'), message: i.message })),
          requestId,
        },
      };
      return reply.code(400).send(body);
    }
    if (err instanceof AppError) {
      if (err.statusCode >= 500) req.log.error({ err: serializeError(err) }, err.message);
      const body: ErrorResponse = {
        error: {
          code: err.code,
          message: err.message,
          ...(err.reason ? { reason: err.reason } : {}),
          ...(err.details !== undefined ? { details: err.details } : {}),
          requestId,
        },
      };
      return reply.code(err.statusCode).send(body);
    }
    const fe = err as FastifyError;
    if (fe.statusCode === 429) {
      return reply.code(429).send({
        error: { code: 'RATE_LIMITED', message: 'Too many requests, slow down', requestId },
      });
    }
    if (fe.statusCode && fe.statusCode >= 400 && fe.statusCode < 500) {
      // Fastify's own client errors (bad JSON, body too large...). Their messages are safe.
      return reply.code(fe.statusCode).send({
        error: { code: 'VALIDATION_FAILED', message: fe.message, requestId },
      });
    }
    // Serialised here as well, so a logger without our serializer cannot leak query values (F4).
    req.log.error({ err: serializeError(err) }, 'unhandled error');
    return reply.code(500).send({
      error: { code: 'INTERNAL', message: 'Something went wrong on our side', requestId },
    });
  });

  return app;
}

/** Stops accepting connections, finishes in-flight requests, then runs cleanup. */
export function installGracefulShutdown(
  app: FastifyInstance,
  cleanup: () => Promise<void> = async () => {},
): void {
  let closing = false;
  const shutdown = async (signal: string) => {
    if (closing) return;
    closing = true;
    app.log.info({ signal }, 'shutting down');
    const timer = setTimeout(() => process.exit(1), 10_000).unref();
    try {
      await app.close();
      await cleanup();
      clearTimeout(timer);
      process.exit(0);
    } catch (err) {
      app.log.error({ err: serializeError(err) }, 'shutdown failed');
      process.exit(1);
    }
  };
  process.once('SIGTERM', () => void shutdown('SIGTERM'));
  process.once('SIGINT', () => void shutdown('SIGINT'));
}
