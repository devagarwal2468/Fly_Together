import { ALL_STATUSES, STATUS_ORDER, type GroupStatus } from '@ft/domain';
import { STATUS_SHORT } from '@/lib/status';

/** Ordinal navy ramp, stage 1 light -> stage 6 dark; every step >= 3:1 on white (spec §2.2). */
export const STAGE_RAMP = [
  '#7692C7',
  '#5171AC',
  '#365692',
  '#26437A',
  '#183060',
  '#0F2248',
] as const;
export const CANCELLED_FILL = '#8E939A';
/** Funnel uses the same ordinal ramp, light -> dark by stage. */
export const FUNNEL_RAMP = ['#7692C7', '#365692', '#183060', '#0F2248'] as const;
export const CHART_1 = '#365692';

export interface Bar {
  key: string;
  label: string;
  value: number;
  fill: string;
}

/** Groups by status in workflow order (all seven statuses, zero-filled). */
export function statusBars(byStatus: Record<string, number>): Bar[] {
  return ALL_STATUSES.map((s: GroupStatus) => {
    const i = STATUS_ORDER.indexOf(s as (typeof STATUS_ORDER)[number]);
    return {
      key: s,
      label: STATUS_SHORT[s],
      value: byStatus[s] ?? 0,
      fill: i >= 0 ? STAGE_RAMP[i]! : CANCELLED_FILL,
    };
  });
}

export function funnelBars(c: {
  created: number;
  reachedMinimum: number;
  quoted: number;
  booked: number;
}): Bar[] {
  const steps: Array<[string, string, number]> = [
    ['created', 'Created', c.created],
    ['reachedMinimum', 'Reached minimum', c.reachedMinimum],
    ['quoted', 'Quoted', c.quoted],
    ['booked', 'Booked', c.booked],
  ];
  return steps.map(([key, label, value], i) => ({ key, label, value, fill: FUNNEL_RAMP[i]! }));
}

/** Share of `part` in `whole` as a whole-number percent string; "—" when undefined. */
export function percent(part: number, whole: number): string {
  if (!whole) return '—';
  return `${Math.round((part / whole) * 100)}%`;
}

export interface RouteRow {
  originCode: string;
  destinationCode: string;
  groups: number;
  seats: number;
}

/** Top `n` routes by seats, the rest folded into "Other" (never a generated extra hue). */
export function topRoutes(routes: RouteRow[], n = 8): Bar[] {
  const sorted = [...routes].sort((a, b) => b.seats - a.seats || b.groups - a.groups);
  const head = sorted.slice(0, n).map((r) => ({
    key: `${r.originCode}-${r.destinationCode}`,
    label: `${r.originCode} → ${r.destinationCode}`,
    value: r.seats,
    fill: CHART_1,
  }));
  const rest = sorted.slice(n);
  if (rest.length) {
    head.push({
      key: 'other',
      label: `Other (${rest.length})`,
      value: rest.reduce((s, r) => s + r.seats, 0),
      fill: '#8E939A',
    });
  }
  return head;
}

const weekFmt = new Intl.DateTimeFormat('en-IN', {
  day: 'numeric',
  month: 'short',
  timeZone: 'Asia/Kolkata',
});

export function weekPoints(weeks: Array<{ weekStart: string; count: number }>) {
  return weeks.map((w) => {
    const d = new Date(
      /^\d{4}-\d{2}-\d{2}$/.test(w.weekStart) ? `${w.weekStart}T00:00:00+05:30` : w.weekStart,
    );
    return {
      key: w.weekStart,
      label: Number.isNaN(d.getTime()) ? w.weekStart : weekFmt.format(d),
      value: w.count,
    };
  });
}
