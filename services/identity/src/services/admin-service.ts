import { z } from 'zod';
import type { AdminUserListQuery, AdminUserListResponse, AdminUserStats } from '@ft/contracts';
import { ValidationError } from '@ft/platform';
import type { IdentityStore, UserCursor } from '../repositories/types';
import type { Clock } from './clock';
import { toUserDto } from './dto';

const DAY_MS = 24 * 60 * 60 * 1000;
const CursorShape = z.object({ t: z.iso.datetime(), i: z.uuid() });

/** Opaque keyset cursor: base64url JSON of the last row's (created_at, id). */
export function encodeCursor(c: UserCursor): string {
  return Buffer.from(JSON.stringify({ t: c.createdAt.toISOString(), i: c.id })).toString(
    'base64url',
  );
}

export function decodeCursor(raw: string): UserCursor {
  try {
    const parsed = CursorShape.parse(JSON.parse(Buffer.from(raw, 'base64url').toString('utf8')));
    return { createdAt: new Date(parsed.t), id: parsed.i };
  } catch {
    throw new ValidationError('Invalid cursor', [{ path: 'cursor', message: 'Invalid cursor' }]);
  }
}

export interface AdminService {
  listUsers(query: AdminUserListQuery): Promise<AdminUserListResponse>;
  stats(): Promise<AdminUserStats>;
}

/** Callers must already have checked the ADMIN permission (route layer). */
export function createAdminService(deps: { store: IdentityStore; clock: Clock }): AdminService {
  return {
    async listUsers({ cursor, limit }) {
      const after = cursor ? decodeCursor(cursor) : undefined;
      // Fetch one extra row to know whether another page exists.
      const rows = await deps.store.users.listActive({
        limit: limit + 1,
        ...(after ? { cursor: after } : {}),
      });
      const page = rows.slice(0, limit);
      const last = page.at(-1);
      return {
        items: page.map(toUserDto),
        nextCursor:
          rows.length > limit && last
            ? encodeCursor({ createdAt: last.createdAt, id: last.id })
            : null,
      };
    },
    stats() {
      return deps.store.users.stats(new Date(deps.clock().getTime() - 7 * DAY_MS));
    },
  };
}
