interface ConsentRecord {
  id: string;
  purpose: string;
  grantedAt: string;
  withdrawnAt: string | null;
}

/**
 * Consent records that get a "Give consent again" button: for each purpose other than the
 * account (which ends only by deleting the account), the latest record, and only when every
 * record of that purpose is withdrawn. Older records stay listed as history (append-only).
 */
export function canGiveAgain(list: readonly ConsentRecord[]): Set<string> {
  const byPurpose = new Map<string, ConsentRecord[]>();
  for (const c of list) byPurpose.set(c.purpose, [...(byPurpose.get(c.purpose) ?? []), c]);
  const ids = new Set<string>();
  for (const [purpose, records] of byPurpose) {
    if (purpose === 'account' || records.some((c) => c.withdrawnAt === null)) continue;
    const latest = records.reduce((a, b) =>
      Date.parse(b.grantedAt) > Date.parse(a.grantedAt) ? b : a,
    );
    ids.add(latest.id);
  }
  return ids;
}
