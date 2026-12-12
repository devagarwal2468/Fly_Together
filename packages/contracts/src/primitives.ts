import { z } from 'zod';
import { ALL_STATUSES, resolveCity, MAX_SEATS_PER_BOOKING } from '@ft/domain';

/** YYYY-MM-DD that is a real calendar date. */
export const IsoDate = z
  .string()
  .regex(/^\d{4}-\d{2}-\d{2}$/, 'Use YYYY-MM-DD')
  .refine((s) => {
    const d = new Date(`${s}T00:00:00Z`);
    return !Number.isNaN(d.getTime()) && d.toISOString().slice(0, 10) === s;
  }, 'Not a real calendar date');

export const IsoDateTime = z.iso.datetime({ offset: true });

/** Accepts an IATA code, city name or alias; outputs the IATA code. */
export const CityCode = z
  .string()
  .trim()
  .min(2)
  .max(60)
  .transform((s, ctx) => {
    const c = resolveCity(s);
    if (!c) {
      ctx.addIssue({ code: 'custom', message: `Unknown city: ${s}` });
      return z.NEVER;
    }
    return c.code;
  });

/** Integer paise, up to ₹10 lakh per seat. */
export const Paise = z.number().int().min(0).max(100_000_000);

export const Seats = z.coerce.number().int().min(1).max(MAX_SEATS_PER_BOOKING);

/** Indian mobile number; normalised to +91XXXXXXXXXX. */
export const IndianMobile = z
  .string()
  .trim()
  .transform((s) => s.replace(/[\s-]/g, ''))
  .pipe(z.string().regex(/^(?:\+91|91|0)?[6-9]\d{9}$/, 'Enter a valid Indian mobile number'))
  .transform((s) => `+91${s.slice(-10)}`);

export const PersonName = z
  .string()
  .trim()
  .min(2)
  .max(80)
  .regex(/^[\p{L}\p{M} .'-]+$/u, 'Name may contain letters, spaces, dots, apostrophes and hyphens');

export const Email = z.string().trim().toLowerCase().pipe(z.email().max(254));

export const Status = z
  .enum(ALL_STATUSES as [string, ...string[]])
  .transform((s) => s as (typeof ALL_STATUSES)[number]);

export const Id = z.string().min(1).max(64);
export const Uuid = z.uuid();
