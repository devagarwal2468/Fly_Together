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
  /**
   * Search sets this so a one-way traveller also sees return-trip groups on the same outbound
   * date (they can fly out with the group), and a return traveller also sees one-way groups.
   * A return-trip group still has to match a requested return date. Off (strict) for the
   * duplicate-group check, where a one-way and a return trip are different groups.
   */
  includeOtherTripTypes?: boolean;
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
  if (wantsReturn !== hasReturn && !c.includeOtherTripTypes) return false;
  if (wantsReturn && hasReturn && dayDiff(group.returnDate!, c.returnDate!) > tol) return false;
  return true;
}

/** True when the group is the kind of trip the traveller asked for (one-way vs return). */
export function sameTripType(group: Pick<MatchableGroup, 'returnDate'>, c: MatchCriteria): boolean {
  return (group.returnDate != null) === (c.returnDate != null);
}

/**
 * Filters to matching groups: closest travel date first, then the trip type asked for (one-way or
 * return), then the fullest group (fills groups faster).
 */
export function rankMatches<T extends MatchableGroup>(groups: readonly T[], c: MatchCriteria): T[] {
  return groups
    .filter((g) => matchesSearch(g, c))
    .sort((a, b) => {
      const d = dayDiff(a.travelDate, c.travelDate) - dayDiff(b.travelDate, c.travelDate);
      if (d !== 0) return d;
      const t = Number(sameTripType(b, c)) - Number(sameTripType(a, c));
      if (t !== 0) return t;
      return b.seatsTaken / b.targetSize - a.seatsTaken / a.targetSize;
    });
}
