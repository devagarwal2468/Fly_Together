export type Role = 'USER' | 'ADMIN';

export type Action =
  | 'group:create'
  | 'group:join'
  | 'group:leave'
  | 'quote:respond'
  | 'group:update-status'
  | 'group:update'
  | 'quote:create'
  | 'passengers:view'
  | 'bookings:manage'
  | 'analytics:view'
  | 'users:view';

const USER_ACTIONS: readonly Action[] = [
  'group:create',
  'group:join',
  'group:leave',
  'quote:respond',
];
const ADMIN_ACTIONS: readonly Action[] = [
  ...USER_ACTIONS,
  'group:update-status',
  'group:update',
  'quote:create',
  'passengers:view',
  'bookings:manage',
  'analytics:view',
  'users:view',
];

const GRANTS: Record<Role, ReadonlySet<Action>> = {
  USER: new Set(USER_ACTIONS),
  ADMIN: new Set(ADMIN_ACTIONS),
};

export function can(role: Role, action: Action): boolean {
  return GRANTS[role].has(action);
}
