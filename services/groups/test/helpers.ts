import { randomUUID } from 'node:crypto';
import { createTestDb } from '@ft/platform/testing';
import { CreateGroupInput, JoinGroupInput, type CreateQuoteInput } from '@ft/contracts';
import type { Database } from '@ft/platform';
import * as schema from '../src/db/schema';
import { MIGRATIONS_FOLDER } from '../src/db/migrations';
import { DEFAULT_RULES, type GroupRules } from '../src/config';
import { createDrizzleUnitOfWork } from '../src/repositories/unit-of-work';
import { createServices, type Actor } from '../src/services';
import { SimulatedCommitmentProvider } from '../src/services/payment';

/**
 * Turns off the per-member seat caps (F6) for suites whose small test groups need one member to
 * hold many seats. The caps themselves are tested with production defaults in seat-limits.test.ts.
 */
export const WITHOUT_SEAT_CAPS = { maxSeatsPerMember: 9, maxMemberShareBps: 10_000 } as const;

/** 2027-01-01 12:00 IST. */
export const NOW = new Date('2027-01-01T06:30:00Z');

export class TestClock {
  constructor(public now: Date = NOW) {}
  advance(ms: number): void {
    this.now = new Date(this.now.getTime() + ms);
  }
  readonly fn = (): Date => this.now;
}

export async function setupServices(opts: { rules?: Partial<GroupRules>; now?: Date } = {}) {
  const { db, close } = await createTestDb(schema, { migrationsFolder: MIGRATIONS_FOLDER });
  const clock = new TestClock(opts.now ?? NOW);
  const payments = new SimulatedCommitmentProvider();
  const rules = { ...DEFAULT_RULES, ...opts.rules };
  const services = createServices({
    uow: createDrizzleUnitOfWork(db, clock.fn),
    rules,
    clock: clock.fn,
    payments,
  });
  return { db: db as Database, close, clock, payments, rules, services };
}

/** A traveller with a verified mobile number (F6), like every real member. */
export function user(name = 'Asha Rawat'): Actor {
  return { userId: randomUUID(), name, role: 'USER', phoneVerified: true };
}

/** A traveller who has not verified a mobile number yet. */
export function unverifiedUser(name = 'Asha Rawat'): Actor {
  return { userId: randomUUID(), name, role: 'USER', phoneVerified: false };
}

export function admin(name = 'Ops Admin'): Actor {
  return { userId: randomUUID(), name, role: 'ADMIN', phoneVerified: true };
}

export function createInput(overrides: Record<string, unknown> = {}): CreateGroupInput {
  return CreateGroupInput.parse({
    originCode: 'BLR',
    destinationCode: 'DEL',
    travelDate: '2027-03-10',
    seats: 2,
    maxAcceptableFare: 500_000,
    contactPhone: '9876543210',
    ...overrides,
  });
}

export function joinInput(overrides: Record<string, unknown> = {}): JoinGroupInput {
  return JoinGroupInput.parse({ seats: 1, ...overrides });
}

export function quoteInput(overrides: Partial<CreateQuoteInput> = {}): CreateQuoteInput {
  return {
    airline: 'IndiGo',
    farePerSeat: 450_000,
    validUntil: '2027-02-01T18:29:00.000Z',
    ...overrides,
  };
}

export function names(n: number, base = 'Asha Rawat'): Array<{ fullName: string }> {
  return Array.from({ length: n }, (_, i) => ({
    fullName: i === 0 ? base : `${base} ${String.fromCharCode(65 + i)}`,
  }));
}
