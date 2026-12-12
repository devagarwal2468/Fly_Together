import { ALL_STATUSES, STATUS_ORDER, type GroupStatus } from '@ft/domain';
import type { AdminStatsDto } from '@ft/contracts';
import type { ServiceContext } from './context';
import { addDays, istToday } from './dates';

const IST_OFFSET_MS = (5 * 60 + 30) * 60_000;
const WEEKS = 8;
const FINAL: readonly GroupStatus[] = ['BOOKING_CONFIRMED', 'CANCELLED'];
const fromStage = (s: GroupStatus) => STATUS_ORDER.slice(STATUS_ORDER.indexOf(s as never));

/** Monday (IST) of each of the last `n` weeks including the current one, oldest first. */
export function weekStarts(now: Date, n: number): string[] {
  const today = istToday(now);
  const dow = new Date(`${today}T00:00:00Z`).getUTCDay(); // 0 = Sunday
  const monday = addDays(today, -((dow + 6) % 7));
  return Array.from({ length: n }, (_, i) => addDays(monday, -7 * (n - 1 - i)));
}

const istMidnight = (date: string) => new Date(Date.parse(`${date}T00:00:00Z`) - IST_OFFSET_MS);

export class StatsService {
  constructor(private readonly ctx: ServiceContext) {}

  /** Demo groups are excluded unless asked for, so dashboards never show seeded data as demand. */
  async get(opts: { includeDemo: boolean }): Promise<AdminStatsDto> {
    const s = this.ctx.uow.stats;
    const demo = opts.includeDemo;
    const weeks = weekStarts(this.ctx.clock(), WEEKS);
    const [counts, passengers, routes, reachedMinimum, quoted, booked, created] = await Promise.all(
      [
        s.countsByStatus(demo),
        s.passengersGrouped(demo),
        s.popularRoutes(demo, 5),
        s.countEverReached(fromStage('MIN_REACHED'), demo),
        s.countEverReached(fromStage('QUOTE_RECEIVED'), demo),
        s.countEverReached(['BOOKING_CONFIRMED'], demo),
        s.createdSince(istMidnight(weeks[0]!), demo),
      ],
    );
    const groupsByStatus = Object.fromEntries(ALL_STATUSES.map((st) => [st, counts[st] ?? 0]));
    const totalGroups = Object.values(groupsByStatus).reduce((a, b) => a + b, 0);
    const perWeek = new Map(weeks.map((w) => [w, 0]));
    for (const at of created) {
      const [week] = weekStarts(at, 1);
      if (week !== undefined && perWeek.has(week)) perWeek.set(week, perWeek.get(week)! + 1);
    }
    return {
      activeGroups: ALL_STATUSES.filter((st) => !FINAL.includes(st)).reduce(
        (sum, st) => sum + (groupsByStatus[st] ?? 0),
        0,
      ),
      totalGroups,
      passengersGrouped: passengers,
      groupsByStatus,
      popularRoutes: routes,
      conversion: { created: totalGroups, reachedMinimum, quoted, booked },
      groupsCreatedPerWeek: weeks.map((w) => ({ weekStart: w, count: perWeek.get(w) ?? 0 })),
    };
  }
}
