import type { ServiceContext } from './context';
import { GroupService } from './group.service';
import { MembershipService } from './membership.service';

export type { Actor, ServiceContext } from './context';

export function createServices(ctx: ServiceContext) {
  return {
    groups: new GroupService(ctx),
    membership: new MembershipService(ctx),
  };
}

export type Services = ReturnType<typeof createServices>;
