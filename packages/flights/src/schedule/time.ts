/** "HH:MM" → minutes after midnight. */
export function minutesOf(hhmm: string): number {
  const m = /^(\d{2}):(\d{2})$/.exec(hhmm);
  if (!m) throw new Error(`Not a HH:MM time: ${hhmm}`);
  return Number(m[1]) * 60 + Number(m[2]);
}

/** Minutes → "HH:MM", wrapping past midnight. */
export function clockOf(minutes: number): string {
  const m = ((minutes % 1440) + 1440) % 1440;
  return `${String(Math.floor(m / 60)).padStart(2, '0')}:${String(m % 60).padStart(2, '0')}`;
}

/** ISO weekdays (1 = Monday ... 7 = Sunday) → bit mask (bit 0 = Monday). */
export function maskOf(days: readonly number[]): number {
  let mask = 0;
  for (const d of days) {
    if (!Number.isInteger(d) || d < 1 || d > 7) throw new Error(`Not an ISO weekday: ${d}`);
    mask |= 1 << (d - 1);
  }
  return mask;
}

/** ISO date → ISO weekday (1 = Monday ... 7 = Sunday). */
export function isoWeekday(isoDate: string): number {
  const day = new Date(`${isoDate}T00:00:00Z`).getUTCDay();
  return day === 0 ? 7 : day;
}

export function runsOn(
  leg: { days: number; validFrom: string; validTo: string },
  isoDate: string,
): boolean {
  return (
    isoDate >= leg.validFrom &&
    isoDate <= leg.validTo &&
    (leg.days & (1 << (isoWeekday(isoDate) - 1))) !== 0
  );
}

export function addDays(isoDate: string, n: number): string {
  return new Date(Date.parse(`${isoDate}T00:00:00Z`) + n * 86_400_000).toISOString().slice(0, 10);
}
