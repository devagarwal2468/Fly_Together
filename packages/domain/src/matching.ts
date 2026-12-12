/** ISO calendar date, YYYY-MM-DD. */
export type IsoDate = string;

export interface MatchableGroup {
  id: string;
  originCode: string;
  destinationCode: string;
  travelDate: IsoDate;
  returnDate: IsoDate | null;
  seatsTaken: number;
  targetSize: number;
}

export interface MatchCriteria {
  originCode: string;
  destinationCode: string;
  travelDate: IsoDate;
  returnDate?: IsoDate | null;
  /** Allowed difference in days for travel and return dates. Default 0 (exact). */
  toleranceDays?: number;
}

const MS_PER_DAY = 86_400_000;

function toUtcDay(d: IsoDate): number {
  const t = Date.parse(`${d}T00:00:00Z`);
  if (Number.isNaN(t)) throw new RangeError(`Invalid ISO date: ${d}`);
  return t / MS_PER_DAY;
}

export function dayDiff(a: IsoDate, b: IsoDate): number {
  return Math.abs(toUtcDay(a) - toUtcDay(b));
}

export function matchesSearch(group: MatchableGroup, c: MatchCriteria): boolean {
  const tol = c.toleranceDays ?? 0;
  if (group.originCode !== c.originCode || group.destinationCode !== c.destinationCode)
    return false;
  if (dayDiff(group.travelDate, c.travelDate) > tol) return false;
  const wantsReturn = c.returnDate != null;
  const hasReturn = group.returnDate != null;
  if (wantsReturn !== hasReturn) return false;
  if (wantsReturn && hasReturn && dayDiff(group.returnDate!, c.returnDate!) > tol) return false;
  return true;
}

/** Filters to matching groups, closest travel date first, then fullest group (fills groups faster). */
export function rankMatches<T extends MatchableGroup>(groups: readonly T[], c: MatchCriteria): T[] {
  return groups
    .filter((g) => matchesSearch(g, c))
    .sort((a, b) => {
      const d = dayDiff(a.travelDate, c.travelDate) - dayDiff(b.travelDate, c.travelDate);
      if (d !== 0) return d;
      return b.seatsTaken / b.targetSize - a.seatsTaken / a.targetSize;
    });
}
