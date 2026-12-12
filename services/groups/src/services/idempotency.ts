import { createHash } from 'node:crypto';
import { BusinessRuleError, ConflictError, ValidationError } from '@ft/platform';

/** JSON with object keys sorted recursively, so logically equal bodies hash the same. */
export function canonicalJson(value: unknown): string {
  if (value === undefined || value === null) return 'null';
  if (Array.isArray(value)) return `[${value.map(canonicalJson).join(',')}]`;
  if (typeof value === 'object') {
    const entries = Object.entries(value as Record<string, unknown>)
      .filter(([, v]) => v !== undefined)
      .sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0));
    return `{${entries.map(([k, v]) => `${JSON.stringify(k)}:${canonicalJson(v)}`).join(',')}}`;
  }
  return JSON.stringify(value);
}

/** SHA-256 over the route (method + concrete path) and the canonical body. */
export function hashRequest(route: string, body: unknown): string {
  return createHash('sha256').update(route).update('\n').update(canonicalJson(body)).digest('hex');
}

const KEY_PATTERN = /^[\x21-\x7e]{1,255}$/;

/** Validates the Idempotency-Key header (printable ASCII, no spaces, at most 255 chars). */
export function parseIdempotencyKey(raw: unknown): string | undefined {
  if (raw === undefined) return undefined;
  const key = typeof raw === 'string' ? raw.trim() : undefined;
  if (key === undefined || !KEY_PATTERN.test(key)) {
    throw new ValidationError('Invalid Idempotency-Key header', [
      { path: 'headers.idempotency-key', message: 'Use 1-255 printable characters without spaces' },
    ]);
  }
  return key;
}

export type ReserveResult =
  | { kind: 'new' }
  | { kind: 'replay'; statusCode: number; body: unknown }
  | { kind: 'mismatch' }
  | { kind: 'in-progress' };

export interface IdempotencyStore {
  /** Atomically claims (userId, key) or reports what is already stored for it. */
  reserve(userId: string, key: string, route: string, requestHash: string): Promise<ReserveResult>;
  complete(userId: string, key: string, statusCode: number, body: unknown): Promise<void>;
  release(userId: string, key: string): Promise<void>;
}

export interface HandlerResult {
  statusCode: number;
  body: unknown;
}

/**
 * Same key + same request → the stored response is replayed and the handler does not run again.
 * Same key + different request → 422 IDEMPOTENCY_KEY_REUSED. Only successful responses are stored;
 * a failed request releases the key (it changed nothing), so the client may retry with it.
 */
export class IdempotencyService {
  constructor(private readonly store: IdempotencyStore) {}

  async execute(
    userId: string,
    key: string | undefined,
    route: string,
    body: unknown,
    handler: () => Promise<HandlerResult>,
  ): Promise<HandlerResult & { replayed: boolean }> {
    if (key === undefined) return { ...(await handler()), replayed: false };

    const reserved = await this.store.reserve(userId, key, route, hashRequest(route, body));
    switch (reserved.kind) {
      case 'replay':
        return { statusCode: reserved.statusCode, body: reserved.body, replayed: true };
      case 'mismatch':
        throw new BusinessRuleError(
          'IDEMPOTENCY_KEY_REUSED',
          'This Idempotency-Key was already used for a different request',
        );
      case 'in-progress':
        throw new ConflictError(
          'IDEMPOTENCY_IN_PROGRESS',
          'A request with this Idempotency-Key is still being processed, retry shortly',
        );
      case 'new':
        break;
    }

    let result: HandlerResult;
    try {
      result = await handler();
    } catch (err) {
      await this.store.release(userId, key);
      throw err;
    }
    if (result.statusCode >= 200 && result.statusCode < 300) {
      await this.store.complete(userId, key, result.statusCode, result.body);
    } else {
      await this.store.release(userId, key);
    }
    return { ...result, replayed: false };
  }
}
