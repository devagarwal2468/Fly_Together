import { pino, type DestinationStream, type Logger, type LoggerOptions } from 'pino';

export type { Logger };

/** Fields that must never reach logs (tokens, credentials, personal contact details). */
export const REDACT_PATHS = [
  'req.headers.authorization',
  'req.headers.cookie',
  'req.headers["x-ft-signature"]',
  'res.headers["set-cookie"]',
  '*.password',
  '*.passwordHash',
  '*.refreshToken',
  '*.accessToken',
  '*.token',
  '*.phone',
  '*.contactPhone',
];

/** A logged error, reduced to fields that cannot carry query values or personal data. */
export interface SerializedError {
  type: string;
  message: string;
  stack?: string;
  code?: string;
  constraint?: string;
  cause?: SerializedError;
}

const MAX_MESSAGE = 500;
const MAX_CAUSE_DEPTH = 3;

/**
 * Removes SQL and bound values from an error message. drizzle's DrizzleQueryError message is
 * `Failed query: <sql>\nparams: <values>`, and the values are emails, names, phones and hashes.
 */
function sanitizeMessage(message: string): string {
  let m = message;
  const params = m.search(/(^|\n)\s*params:/);
  if (params >= 0) m = m.slice(0, params);
  if (/^Failed query:/.test(m)) m = 'Failed query';
  return m.length > MAX_MESSAGE ? `${m.slice(0, MAX_MESSAGE)}…` : m;
}

/** The stack starts with "<name>: <message>", which repeats the unsafe message: rebuild it. */
function sanitizeStack(stack: string, type: string, message: string): string {
  const frames = stack.indexOf('\n    at ');
  return `${type}: ${message}${frames >= 0 ? stack.slice(frames) : ''}`;
}

function serialize(value: unknown, depth: number): SerializedError | undefined {
  if (value === undefined || value === null) return undefined;
  if (typeof value !== 'object') {
    return { type: typeof value, message: sanitizeMessage(String(value)) };
  }
  const e = value as Record<string, unknown>;
  let type: string;
  if (value instanceof Error) {
    type = value.constructor.name !== 'Error' ? value.constructor.name : value.name;
  } else {
    type = typeof e.type === 'string' ? e.type : 'Object';
  }
  const message = sanitizeMessage(typeof e.message === 'string' ? e.message : '');
  const out: SerializedError = { type, message };
  if (typeof e.stack === 'string') out.stack = sanitizeStack(e.stack, type, message);
  if (typeof e.code === 'string' || typeof e.code === 'number') out.code = String(e.code);
  if (typeof e.constraint === 'string') out.constraint = e.constraint;
  if (depth < MAX_CAUSE_DEPTH && e.cause !== undefined) {
    const cause = serialize(e.cause, depth + 1);
    if (cause) out.cause = cause;
  }
  return out;
}

/**
 * pino `err` serializer that keeps only name, message (without SQL text or `params:`), code,
 * constraint and stack, recursively for `cause`. Everything else (`params`, `query`, pg's
 * `detail`, `where`...) is dropped, because those carry the values of the failed statement.
 */
export function serializeError(err: unknown): SerializedError | undefined {
  return serialize(err, 0);
}

export function createLogger(opts: {
  service: string;
  level?: string;
  pretty?: boolean;
  /** Where log lines go (default stdout). Tests pass a stream to inspect the output. */
  destination?: DestinationStream;
}): Logger {
  const options: LoggerOptions = {
    level: opts.level ?? 'info',
    base: { service: opts.service },
    redact: { paths: REDACT_PATHS, censor: '[redacted]' },
    serializers: { err: serializeError },
    timestamp: pino.stdTimeFunctions.isoTime,
    formatters: { level: (label) => ({ level: label }) },
  };
  if (opts.pretty) {
    return pino({
      ...options,
      transport: { target: 'pino-pretty', options: { singleLine: true } },
    });
  }
  return opts.destination ? pino(options, opts.destination) : pino(options);
}
