'use server';

import { revalidatePath } from 'next/cache';
import { redirect } from 'next/navigation';
import { z } from 'zod';
import { CreateGroupInput, IndianMobile, PHONE_VERIFICATION_REQUIRED } from '@ft/contracts';
import { MAX_SEATS_PER_BOOKING } from '@ft/domain';
import { api, refreshFromCookie, type ApiResult } from '@/lib/server/api/client';
import { Group } from '@/lib/server/api/schemas';
import { errorState, textValues, zodFieldErrors } from '@/lib/server/action-helpers';
import { getSession } from '@/lib/server/session';
import { parseRupeesToPaise } from '@/lib/format';
import { verifyPhoneHref } from '@/lib/phone-verification';
import type { ActionState } from './state';

const now = () => Date.now();
const GroupId = z
  .string()
  .min(1)
  .max(64)
  .regex(/^[A-Za-z0-9_-]+$/);

/** Every action authenticates itself; render-time gating is not a security boundary. */
async function requireSessionOrLogin(next: string) {
  const s = await getSession();
  if (s.status === 'anonymous') redirect(`/login?next=${encodeURIComponent(next)}`);
  return s;
}

/**
 * F6: groups refuses create/join without the token's `pv` claim. If the account was verified
 * after this token was issued (another tab or device), refresh once and try again; otherwise
 * return the refusal so the caller sends the person to verify.
 */
async function retryIfVerifiedSince<T>(
  res: ApiResult<T>,
  again: () => Promise<ApiResult<T>>,
): Promise<ApiResult<T>> {
  if (res.ok || res.error.reason !== PHONE_VERIFICATION_REQUIRED) return res;
  const s = await getSession();
  if (s.status !== 'authenticated' || !s.user.phoneVerifiedAt) return res;
  return (await refreshFromCookie()) ? again() : res;
}

function afterMutation() {
  // Group, dashboard and notification views all derive from the same data.
  revalidatePath('/', 'layout');
}

const CREATE_FIELDS = [
  'title',
  'originCode',
  'destinationCode',
  'travelDate',
  'returnDate',
  'seats',
  'preferredAirline',
  'maxAcceptableFare',
  'referenceIndividualFare',
  'contactPhone',
];

export async function createGroupAction(_prev: ActionState, form: FormData): Promise<ActionState> {
  await requireSessionOrLogin('/groups/new');
  const values = textValues(form, CREATE_FIELDS);
  const blank = (k: string) => (values[k] ?? '').trim() === '';
  const fieldErrors: Record<string, string> = {};
  const maxFare = parseRupeesToPaise(values.maxAcceptableFare);
  if (maxFare == null || maxFare <= 0)
    fieldErrors.maxAcceptableFare = 'Enter the most you would pay per seat, in rupees';
  const refFare = blank('referenceIndividualFare')
    ? null
    : parseRupeesToPaise(values.referenceIndividualFare);
  if (!blank('referenceIndividualFare') && refFare == null)
    fieldErrors.referenceIndividualFare = 'Enter an amount in rupees';

  const parsed = CreateGroupInput.safeParse({
    title: blank('title') ? undefined : values.title,
    originCode: values.originCode ?? '',
    destinationCode: values.destinationCode ?? '',
    travelDate: values.travelDate ?? '',
    returnDate: blank('returnDate') ? null : values.returnDate,
    seats: values.seats ?? '1',
    preferredAirline: blank('preferredAirline') ? null : values.preferredAirline,
    maxAcceptableFare: maxFare ?? 0,
    referenceIndividualFare: refFare,
    contactPhone: values.contactPhone ?? '',
    shareNameWithGroup: form.get('shareNameWithGroup') === 'on',
  });
  if (!parsed.success || Object.keys(fieldErrors).length) {
    const errs = { ...(parsed.success ? {} : zodFieldErrors(parsed.error)), ...fieldErrors };
    return {
      status: 'error',
      values,
      fieldErrors: errs,
      message: 'Some details need fixing.',
      at: now(),
    };
  }
  const today = new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Kolkata' }).format(new Date());
  if (parsed.data.travelDate <= today) {
    return {
      status: 'error',
      values,
      fieldErrors: { travelDate: 'Choose a date after today' },
      message: 'Some details need fixing.',
      at: now(),
    };
  }

  const create = () =>
    api('/api/groups', {
      method: 'POST',
      body: parsed.data,
      schema: Group,
      auth: 'required',
      canRefresh: true,
    });
  const res = await retryIfVerifiedSince(await create(), create);
  if (!res.ok) {
    if (res.error.status === 401) redirect('/login?next=/groups/new');
    if (res.error.reason === PHONE_VERIFICATION_REQUIRED) {
      // Keeps the form as typed; the alert links to the verify step and back.
      return {
        status: 'error',
        values,
        reason: PHONE_VERIFICATION_REQUIRED,
        message: 'Please verify your mobile number before you start a group.',
        at: now(),
      };
    }
    if (res.error.reason === 'MATCHING_GROUP_EXISTS') {
      const ids = (res.error.details as { groupIds?: unknown } | undefined)?.groupIds;
      return {
        status: 'error',
        values,
        reason: 'MATCHING_GROUP_EXISTS',
        groupIds: Array.isArray(ids)
          ? ids.filter((x): x is string => typeof x === 'string').slice(0, 5)
          : [],
        message:
          'A group for this route and date already exists. Join it instead, so the group fills faster.',
        at: now(),
      };
    }
    return errorState(res.error, values);
  }
  afterMutation();
  redirect(`/groups/${res.data.id}?created=1`);
}

export async function joinGroupAction(
  groupId: string,
  _prev: ActionState,
  form: FormData,
): Promise<ActionState> {
  const id = GroupId.parse(groupId);
  await requireSessionOrLogin(`/groups/${id}`);
  const values = textValues(form, ['seats', 'contactPhone']);
  const seats = Number(values.seats ?? '1');
  if (!Number.isInteger(seats) || seats < 1 || seats > MAX_SEATS_PER_BOOKING) {
    return {
      status: 'error',
      values,
      fieldErrors: { seats: `Choose 1 to ${MAX_SEATS_PER_BOOKING} seats` },
      at: now(),
    };
  }
  let contactPhone: string | undefined;
  if ((values.contactPhone ?? '').trim()) {
    const p = IndianMobile.safeParse(values.contactPhone);
    if (!p.success) {
      return {
        status: 'error',
        values,
        fieldErrors: { contactPhone: 'Enter a valid 10-digit Indian mobile number' },
        at: now(),
      };
    }
    contactPhone = p.data;
  }
  const key = z.uuid().safeParse(form.get('idempotencyKey'));
  const idempotencyKey = key.success ? key.data : crypto.randomUUID();
  // A refused join changes nothing and releases its Idempotency-Key, so the retry may reuse it.
  const join = () =>
    api(`/api/groups/${id}/join`, {
      method: 'POST',
      body: { seats, shareNameWithGroup: form.get('shareNameWithGroup') === 'on', contactPhone },
      auth: 'required',
      canRefresh: true,
      idempotencyKey,
    });
  const res = await retryIfVerifiedSince(await join(), join);
  if (!res.ok) {
    if (res.error.status === 401) redirect(`/login?next=/groups/${id}`);
    // F6: verify the number, then come back to this group's join panel.
    if (res.error.reason === PHONE_VERIFICATION_REQUIRED)
      redirect(verifyPhoneHref(`/groups/${id}#join`));
    const reasons: Record<string, string> = {
      GROUP_FULL: 'There are not enough seats left in this group for that many travellers.',
      ALREADY_MEMBER: 'You are already in this group.',
      DEADLINE_PASSED: 'This group has stopped taking new travellers.',
      GROUP_CLOSED: 'This group is no longer taking new travellers.',
    };
    if (res.error.reason && reasons[res.error.reason]) {
      return {
        status: 'error',
        values,
        reason: res.error.reason,
        message: reasons[res.error.reason],
        at: now(),
      };
    }
    return errorState(res.error, values);
  }
  afterMutation();
  return {
    status: 'success',
    message: `You joined with ${seats} ${seats === 1 ? 'seat' : 'seats'}.`,
    at: now(),
  };
}

export async function leaveGroupAction(groupId: string, _prev: ActionState): Promise<ActionState> {
  const id = GroupId.parse(groupId);
  await requireSessionOrLogin(`/groups/${id}`);
  const res = await api(`/api/groups/${id}/leave`, {
    method: 'POST',
    auth: 'required',
    canRefresh: true,
  });
  if (!res.ok) {
    if (res.error.reason === 'BOOKING_LOCKED') {
      return {
        status: 'error',
        message: 'Seats can no longer be released at this stage.',
        at: now(),
      };
    }
    return errorState(res.error);
  }
  afterMutation();
  return { status: 'success', message: 'You left the group. Your seats were released.', at: now() };
}

const GovernmentIdName = z
  .string()
  .trim()
  .transform((v) => v.replace(/\s+/g, ' '))
  .pipe(
    z
      .string()
      .min(2, 'Enter the full name as printed on the ID')
      .max(80, 'Use at most 80 characters')
      .regex(/^[\p{L}\p{M} .'-]+$/u, 'Use letters, spaces, dots, apostrophes and hyphens only'),
  );

export async function respondToQuoteAction(
  groupId: string,
  seats: number,
  _prev: ActionState,
  form: FormData,
): Promise<ActionState> {
  const id = GroupId.parse(groupId);
  await requireSessionOrLogin(`/groups/${id}`);
  const decision = form.get('decision');
  if (decision === 'REJECT') {
    const res = await api(`/api/groups/${id}/quote-response`, {
      method: 'POST',
      body: { decision: 'REJECT' },
      auth: 'required',
      canRefresh: true,
    });
    if (!res.ok) return errorState(res.error);
    afterMutation();
    return {
      status: 'success',
      message: 'You declined this quote. Your seats were not committed.',
      at: now(),
    };
  }
  if (decision !== 'CONFIRM')
    return { status: 'error', message: 'Choose confirm or decline.', at: now() };

  const count = Math.min(Math.max(Math.trunc(seats), 1), MAX_SEATS_PER_BOOKING);
  const values: Record<string, string> = {};
  const fieldErrors: Record<string, string> = {};
  const passengers: Array<{ fullName: string }> = [];
  for (let i = 0; i < count; i++) {
    const raw = String(form.get(`passenger-${i}`) ?? '');
    values[`passenger-${i}`] = raw;
    const p = GovernmentIdName.safeParse(raw);
    if (p.success) passengers.push({ fullName: p.data });
    else fieldErrors[`passenger-${i}`] = p.error.issues[0]?.message ?? 'Enter a valid name';
  }
  if (form.get('namesMatchGovernmentId') !== 'on') {
    fieldErrors.namesMatchGovernmentId = 'Please confirm the names match each government ID';
  }
  if (Object.keys(fieldErrors).length) {
    return {
      status: 'error',
      values,
      fieldErrors,
      message: 'Check the passenger names.',
      at: now(),
    };
  }
  const res = await api(`/api/groups/${id}/quote-response`, {
    method: 'POST',
    body: { decision: 'CONFIRM', passengers, namesMatchGovernmentId: true },
    auth: 'required',
    canRefresh: true,
  });
  if (!res.ok) return errorState(res.error, values);
  afterMutation();
  return {
    status: 'success',
    message: 'You confirmed your seats. We recorded the names you entered.',
    at: now(),
  };
}

export async function cancelBookingAction(
  bookingId: string,
  _prev: ActionState,
): Promise<ActionState> {
  const id = GroupId.parse(bookingId);
  await requireSessionOrLogin('/dashboard/bookings');
  const res = await api(`/api/bookings/${id}/cancel`, {
    method: 'POST',
    auth: 'required',
    canRefresh: true,
  });
  if (!res.ok) {
    if (res.error.reason === 'REFUND_POLICY_OFFLINE') {
      return {
        status: 'error',
        reason: 'REFUND_POLICY_OFFLINE',
        message:
          'This booking has already been made with the airline, so it cannot be cancelled online. The airline’s group cancellation rules apply; raise a request through the grievance page.',
        at: now(),
      };
    }
    return errorState(res.error);
  }
  afterMutation();
  return { status: 'success', message: 'Your booking request was cancelled.', at: now() };
}
