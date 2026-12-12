import type { Role } from '@ft/domain';
import type { GroupRules } from '../config';
import type { UnitOfWork } from '../repositories/types';
import type { PaymentProvider } from './payment';

/** The authenticated caller, from the verified access token. */
export interface Actor {
  userId: string;
  /** Full name from the token's `name` claim. */
  name: string;
  role: Role;
}

export interface ServiceContext {
  uow: UnitOfWork;
  rules: GroupRules;
  clock: () => Date;
  payments: PaymentProvider;
}
