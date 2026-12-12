'use server';

import { refresh } from 'next/cache';
import { z } from 'zod';
import { ALL_STATUSES, allowedTransitions, type GroupStatus } from '@ft/domain';
import { istLocalToIso, percentToBps } from '@/components/admin/admin-format';
import { parseRupeesToPaise } from '@/lib/format';
import { api } from '@/lib/server/api/client';
import { getAdminGroup } from '@/lib/server/api/admin';
import { errorState, textValues } from '@/lib/server/action-helpers';
import { getSession } from '@/lib/server/session';
import type { ActionState } from './state';

/**
 * Admin mutations. Each action re-verifies the session role itself (a page-level check does not
 * protect a Server Action); the gateway and the groups service check the role again.
 */
async function assertAdmin(): Promise<ActionState | null> {
  const s = await getSession();
  if (s.status === 'unavailable') {
    return {
      status: 'error',
      message: 'The service is not reachable right now. Please try again in a minute.',
      at: Date.now(),
    };
  }
  if (s.status !== 'authenticated')
    return {
      status: 'error',
      message: 'Your session has ended. Please sign in again.',
      at: Date.now(),
    };
  if (s.user.role !== 'ADMIN')
    return { status: 'error', message: 'You do not have permission to do that.', at: Date.now() };
  return null;
}

const Id = z
  .string()
  .min(1)
  .max(64)
  .regex(/^[A-Za-z0-9-]+$/);

function fail(
  message: string,
  fieldErrors: Record<string, string>,
  values?: Record<string, string>,
): ActionState {
  return { status: 'error', message, fieldErrors, values, at: Date.now() };
}

function done(message: string): ActionState {
  refresh();
  return { status: 'success', message, at: Date.now() };
}

function str(form: FormData, key: string): string {
  const v = form.get(key);
  return typeof v === 'string' ? v.trim() : '';
}

const STATUS_SET = new Set<string>(ALL_STATUSES);

export async function changeStatusAction(
  groupId: string,
  _prev: ActionState,
  form: FormData,
): Promise<ActionState> {
  const denied = await assertAdmin();
  if (denied) return denied;
  if (!Id.safeParse(groupId).success) return fail('Unknown group.', {});
  const status = str(form, 'status');
  const note = str(form, 'note');
  if (!STATUS_SET.has(status)) return fail('Choose a valid status.', {});
  if (note.length > 500)
    return fail('Keep the note under 500 characters.', { note: 'At most 500 characters' });

  // Re-read the current status so a stale page cannot request a transition the workflow forbids.
  const current = await getAdminGroup(groupId);
  if (!current.ok) return errorState(current.error);
  if (!allowedTransitions(current.data.status as GroupStatus).includes(status as GroupStatus)) {
    return fail('That status change is no longer allowed. The page has been refreshed.', {});
  }
  const res = await api(`/api/admin/groups/${encodeURIComponent(groupId)}/status`, {
    method: 'POST',
    body: { status, ...(note ? { note } : {}) },
    auth: 'required',
    canRefresh: true,
  });
  if (!res.ok) return errorState(res.error);
  return done('Status updated. Members are notified.');
}

const EDIT_KEYS = [
  'title',
  'minGroupSize',
  'targetSize',
  'estimatedIndividualFare',
  'individualFareBasis',
  'individualFareObservedAt',
  'targetGroupFare',
  'bookingDeadline',
];

export async function updateGroupAction(
  groupId: string,
  _prev: ActionState,
  form: FormData,
): Promise<ActionState> {
  const denied = await assertAdmin();
  if (denied) return denied;
  if (!Id.safeParse(groupId).success) return fail('Unknown group.', {});
  const values = textValues(form, EDIT_KEYS);
  const errors: Record<string, string> = {};
  const body: Record<string, unknown> = {};

  const title = str(form, 'title');
  if (title.length < 3 || title.length > 80) errors.title = 'Use 3 to 80 characters';
  else body.title = title;

  const min = Number(str(form, 'minGroupSize'));
  const target = Number(str(form, 'targetSize'));
  if (!Number.isInteger(min) || min < 2 || min > 500)
    errors.minGroupSize = 'Whole number from 2 to 500';
  if (!Number.isInteger(target) || target < 2 || target > 500)
    errors.targetSize = 'Whole number from 2 to 500';
  if (!errors.minGroupSize && !errors.targetSize && min > target)
    errors.minGroupSize = 'Minimum cannot exceed the target size';
  if (!errors.minGroupSize) body.minGroupSize = min;
  if (!errors.targetSize) body.targetSize = target;

  for (const key of ['estimatedIndividualFare', 'targetGroupFare'] as const) {
    const raw = str(form, key);
    if (raw === '') body[key] = null;
    else {
      const p = parseRupeesToPaise(raw);
      if (p == null || p === 0) errors[key] = 'Enter an amount in rupees, e.g. 7850';
      else body[key] = p;
    }
  }

  const basis = str(form, 'individualFareBasis');
  if (basis.length > 200) errors.individualFareBasis = 'At most 200 characters';
  body.individualFareBasis = basis === '' ? null : basis;
  if (body.estimatedIndividualFare != null && !basis) {
    errors.individualFareBasis = 'Say where the solo-fare estimate comes from';
  }
  const observed = str(form, 'individualFareObservedAt');
  if (observed && !/^\d{4}-\d{2}-\d{2}$/.test(observed))
    errors.individualFareObservedAt = 'Use a date';
  body.individualFareObservedAt = observed === '' ? null : observed;

  const deadline = str(form, 'bookingDeadline');
  if (deadline) {
    const iso = istLocalToIso(deadline);
    if (!iso) errors.bookingDeadline = 'Enter a valid date and time';
    else body.bookingDeadline = iso;
  }
  body.isDemo = form.get('isDemo') === 'on';

  if (Object.keys(errors).length) return fail('Some details need fixing.', errors, values);
  const res = await api(`/api/admin/groups/${encodeURIComponent(groupId)}`, {
    method: 'PATCH',
    body,
    auth: 'required',
    canRefresh: true,
  });
  if (!res.ok) return errorState(res.error, values);
  return done('Group details saved.');
}

const QUOTE_KEYS = [
  'airline',
  'flightNumber',
  'flightDetails',
  'farePerSeat',
  'baseFarePerSeat',
  'taxesAndFeesPerSeat',
  'depositPercent',
  'balanceDueAt',
  'nameSubmissionDeadline',
  'seatsOffered',
  'validUntil',
  'conditions',
  'cancellationTerms',
  'bestIndividualFareAtQuote',
];

export async function addQuoteAction(
  groupId: string,
  _prev: ActionState,
  form: FormData,
): Promise<ActionState> {
  const denied = await assertAdmin();
  if (denied) return denied;
  if (!Id.safeParse(groupId).success) return fail('Unknown group.', {});
  const values = textValues(form, QUOTE_KEYS);
  const errors: Record<string, string> = {};
  const body: Record<string, unknown> = {};

  const airline = str(form, 'airline');
  if (airline.length < 2 || airline.length > 60)
    errors.airline = 'Enter the airline name (2 to 60 characters)';
  else body.airline = airline;

  const flightNumber = str(form, 'flightNumber');
  if (flightNumber) {
    if (flightNumber.length < 2 || flightNumber.length > 12)
      errors.flightNumber = 'Use 2 to 12 characters, e.g. 6E 2134';
    else body.flightNumber = flightNumber;
  }
  const flightDetails = str(form, 'flightDetails');
  if (flightDetails.length > 200) errors.flightDetails = 'At most 200 characters';
  else if (flightDetails) body.flightDetails = flightDetails;

  const money = (key: string, required: boolean) => {
    const raw = str(form, key);
    if (!raw) {
      if (required) errors[key] = 'Required';
      return undefined;
    }
    const p = parseRupeesToPaise(raw);
    if (p == null || (required && p === 0)) {
      errors[key] = 'Enter an amount in rupees, e.g. 6480';
      return undefined;
    }
    body[key] = p;
    return p;
  };
  const fare = money('farePerSeat', true);
  const base = money('baseFarePerSeat', false);
  const taxes = money('taxesAndFeesPerSeat', false);
  money('bestIndividualFareAtQuote', false);
  if (fare != null && base != null && taxes != null && base + taxes !== fare) {
    errors.taxesAndFeesPerSeat = 'Base fare plus taxes and fees must equal the fare per seat';
  }

  const deposit = str(form, 'depositPercent');
  if (deposit) {
    const bps = percentToBps(deposit);
    if (bps == null) errors.depositPercent = 'Enter a percentage from 0 to 100';
    else body.depositPercentBps = bps;
  }

  const seatsOffered = str(form, 'seatsOffered');
  if (seatsOffered) {
    const n = Number(seatsOffered);
    if (!Number.isInteger(n) || n < 1 || n > 500)
      errors.seatsOffered = 'Whole number from 1 to 500';
    else body.seatsOffered = n;
  }

  const when = (key: string, required: boolean, future: boolean) => {
    const raw = str(form, key);
    if (!raw) {
      if (required) errors[key] = 'Required';
      return;
    }
    const iso = istLocalToIso(raw);
    if (!iso) errors[key] = 'Enter a valid date and time';
    else if (future && new Date(iso).getTime() <= Date.now()) errors[key] = 'Must be in the future';
    else body[key] = iso;
  };
  when('validUntil', true, true);
  when('balanceDueAt', false, false);
  when('nameSubmissionDeadline', false, false);

  for (const key of ['conditions', 'cancellationTerms'] as const) {
    const v = str(form, key);
    if (v.length > 2000) errors[key] = 'At most 2000 characters';
    else if (v) body[key] = v;
  }
  if (body.bestIndividualFareAtQuote != null)
    body.bestIndividualFareObservedAt = new Date().toISOString();

  if (Object.keys(errors).length) return fail('Some quote details need fixing.', errors, values);
  const res = await api(`/api/admin/groups/${encodeURIComponent(groupId)}/quotes`, {
    method: 'POST',
    body,
    auth: 'required',
    canRefresh: true,
  });
  if (!res.ok) return errorState(res.error, values);
  return done('Quote published. Members are notified.');
}

const BOOKING_STATUSES = new Set(['CONFIRMED', 'DECLINED', 'BOOKED', 'CANCELLED']);

export async function updateBookingStatusAction(
  bookingId: string,
  _prev: ActionState,
  form: FormData,
): Promise<ActionState> {
  const denied = await assertAdmin();
  if (denied) return denied;
  if (!Id.safeParse(bookingId).success) return fail('Unknown booking.', {});
  const status = str(form, 'status');
  if (!BOOKING_STATUSES.has(status)) return fail('Choose a valid booking status.', {});
  const res = await api(`/api/admin/bookings/${encodeURIComponent(bookingId)}`, {
    method: 'PATCH',
    body: { status },
    auth: 'required',
    canRefresh: true,
  });
  if (!res.ok) return errorState(res.error);
  return done('Booking status updated.');
}
