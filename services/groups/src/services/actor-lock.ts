import { UnauthenticatedError } from '@ft/platform';
import type { Repositories } from '../repositories/types';

/**
 * Takes the per-user advisory lock (always before any group lock) and refuses a user who was
 * erased. The user.erased handler takes the same lock, so a join or creation that raced the
 * erasure either finishes before it (and is then cleaned up by it) or sees the erasure and stops.
 */
export async function lockActor(r: Repositories, userId: string): Promise<void> {
  await r.members.lockUser(userId);
  if (await r.erasedUsers.isErased(userId)) {
    throw new UnauthenticatedError('This account has been deleted');
  }
}
