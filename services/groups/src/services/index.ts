import type { ServiceContext } from './context';
import { AdminService } from './admin.service';
import { BookingService } from './booking.service';
import { GroupService } from './group.service';
import { MembershipService } from './membership.service';
import { QuoteService } from './quote.service';
import { StatsService } from './stats.service';

export type { Actor, ServiceContext } from './context';

export function createServices(ctx: ServiceContext) {
  return {
    groups: new GroupService(ctx),
    membership: new MembershipService(ctx),
    quotes: new QuoteService(ctx),
    bookings: new BookingService(ctx),
    admin: new AdminService(ctx),
    stats: new StatsService(ctx),
  };
}

export type Services = ReturnType<typeof createServices>;
