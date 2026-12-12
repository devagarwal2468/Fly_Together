import type { Logger } from '@ft/platform';
import type { IdentityStore } from '../repositories/types';
import type { Clock } from './clock';
import type { PasswordHasher } from './password-hasher';
import { checkPasswordPolicy } from './password-policy';

/**
 * Creates the operator account from ADMIN_EMAIL/ADMIN_PASSWORD on startup if it does not exist.
 * An existing account with that email is left untouched (never promoted, password not reset).
 */
export async function ensureAdmin(
  deps: { store: IdentityStore; hasher: PasswordHasher; logger: Logger; clock?: Clock },
  admin: { email: string; password: string },
): Promise<'created' | 'exists'> {
  const email = admin.email.trim().toLowerCase();
  const existing = await deps.store.users.findByEmail(email);
  if (existing) {
    if (existing.role !== 'ADMIN') {
      deps.logger.warn('ADMIN_EMAIL belongs to an existing non-admin account; not promoting it');
    }
    return 'exists';
  }
  const issues = checkPasswordPolicy(admin.password, { email });
  if (issues.length > 0) {
    throw new Error(`ADMIN_PASSWORD rejected: ${issues.map((i) => i.message).join('; ')}`);
  }
  const passwordHash = await deps.hasher.hash(admin.password);
  const created = await deps.store.transaction(async (repos) => {
    const user = await repos.users.insertIfEmailFree({
      email,
      name: 'Operations Admin',
      phone: null,
      passwordHash,
      role: 'ADMIN',
      createdAt: (deps.clock ?? (() => new Date()))(),
    });
    if (user) {
      await repos.events.publish('user.registered', {
        userId: user.id,
        name: user.name,
        recipientUserIds: [user.id],
      });
    }
    return user;
  });
  if (!created) return 'exists'; // another instance created it concurrently
  deps.logger.info('bootstrap admin account created');
  return 'created';
}
