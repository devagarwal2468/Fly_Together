/** Pure admin helpers (no React, no server imports) so they can be unit tested. */

/** "+919876543210" -> "+91 98•••••210". Short or odd values are masked almost entirely. */
export function maskPhone(phone: string | null | undefined): string {
  if (!phone) return '—';
  const digits = phone.replace(/\D/g, '');
  const local = digits.length > 10 && digits.startsWith('91') ? digits.slice(-10) : digits;
  if (local.length < 6) return '•'.repeat(Math.max(local.length, 4));
  return `+91 ${local.slice(0, 2)}${'•'.repeat(local.length - 5)}${local.slice(-3)}`;
}

/** Pretty full number for an explicit reveal: "+91 98765 43210". */
export function formatPhone(phone: string | null | undefined): string {
  if (!phone) return '—';
  const digits = phone.replace(/\D/g, '');
  const local = digits.length > 10 && digits.startsWith('91') ? digits.slice(-10) : digits;
  return local.length === 10 ? `+91 ${local.slice(0, 5)} ${local.slice(5)}` : phone;
}

/**
 * A `<input type="datetime-local">` value is a wall-clock time; admins enter it in IST.
 * "2026-10-15T14:00" -> "2026-10-15T14:00:00+05:30". Returns null for anything else.
 */
export function istLocalToIso(value: string | null | undefined): string | null {
  if (!value) return null;
  const m = /^(\d{4}-\d{2}-\d{2})T(\d{2}):(\d{2})(?::(\d{2}))?$/.exec(value.trim());
  if (!m) return null;
  const iso = `${m[1]}T${m[2]}:${m[3]}:${m[4] ?? '00'}+05:30`;
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return null;
  // Reject impossible dates that Date would roll over (e.g. 2026-02-31).
  const back = isoToIstLocal(d.toISOString());
  return back === `${m[1]}T${m[2]}:${m[3]}` ? iso : null;
}

/** ISO instant -> "YYYY-MM-DDTHH:mm" in IST, for prefilling datetime-local inputs. */
export function isoToIstLocal(iso: string | null | undefined): string {
  if (!iso) return '';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '';
  const ist = new Date(d.getTime() + 330 * 60_000);
  return ist.toISOString().slice(0, 16);
}

/** "25" or "12.5" -> basis points (2500, 1250). */
export function percentToBps(value: string | null | undefined): number | null {
  if (value == null || value.trim() === '') return null;
  const v = value.trim();
  if (!/^\d{1,3}(\.\d{1,2})?$/.test(v)) return null;
  const bps = Math.round(Number(v) * 100);
  return bps >= 0 && bps <= 10_000 ? bps : null;
}

export const BOOKING_STATUS_LABELS: Record<string, string> = {
  CONFIRMED: 'Confirmed by member',
  DECLINED: 'Declined',
  BOOKED: 'Booked',
  CANCELLED: 'Cancelled',
};
