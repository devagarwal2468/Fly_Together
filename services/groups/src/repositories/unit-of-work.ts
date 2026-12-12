import type { Database } from '@ft/platform';
import { repositories, statsRepository } from './drizzle';
import type { UnitOfWork } from './types';

export function createDrizzleUnitOfWork(
  db: Database,
  clock: () => Date = () => new Date(),
): UnitOfWork {
  return {
    read: repositories(db, clock),
    stats: statsRepository(db),
    transaction: (fn) => db.transaction((tx) => fn(repositories(tx, clock))),
  };
}
