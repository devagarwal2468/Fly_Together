'use server';

import { revalidatePath } from 'next/cache';
import { redirect } from 'next/navigation';
import { IndianMobile, PhoneVerificationConfirm } from '@ft/contracts';
import { api, refreshFromCookie, type ApiError } from '@/lib/server/api/client';
import { PhoneChallenge, UserDto } from '@/lib/server/api/schemas';
import { errorState, textValues } from '@/lib/server/action-helpers';
import { getSession } from '@/lib/server/session';
import { verifyPhoneHref } from '@/lib/phone-verification';
import { safeNextPath } from '@/lib/safe-path';
import type { ActionState } from './state';

/*
 * Phone verification (F6). Every action authenticates itself and reads `next` from the form,
 * through safeNextPath, so a crafted form can only send the person to a same-site path.
 */

const now = () => Date.now();
const nextOf = (form: FormData) => safeNextPath(form.get('next'));

async function requireLogin(next: string) {
  const s = await getSession();
  if (s.status === 'anonymous')
    redirect(`/login?next=${encodeURIComponent(verifyPhoneHref(next))}`);
}

const ASK_AGAIN = 'Please ask for a new code.';

/** Plain-English messages for the identity service's reasons; unknown ones use errorState. */
function phoneError(error: ApiError, values?: Record<string, string>): ActionState {
  const base = { status: 'error' as const, values, reason: error.reason, at: now() };
  switch (error.reason) {
    case 'PHONE_IN_USE':
      return {
        ...base,
        fieldErrors: {
          phone:
            'This number is already verified on another FlyTogether account. Use a different number.',
        },
      };
    case 'RESEND_COOLDOWN':
      return { ...base, message: error.message || 'Please wait a minute before asking again.' };
    case 'TOO_MANY_CODES':
      return {
        ...base,
        message: 'Too many codes were requested today. Please try again tomorrow.',
      };
    case 'SMS_UNAVAILABLE':
      return {
        ...base,
        message: 'We could not send a text message right now. Please try again in a few minutes.',
      };
    case 'INCORRECT_CODE':
      return { ...base, fieldErrors: { code: error.message || 'That code is not correct.' } };
    case 'CODE_EXPIRED':
      return { ...base, message: `That code has expired. ${ASK_AGAIN}` };
    case 'TOO_MANY_WRONG_CODES':
      return { ...base, message: `That code was entered wrongly too many times. ${ASK_AGAIN}` };
    case 'NO_PENDING_CODE':
      return { ...base, message: `There is no code waiting to be checked. ${ASK_AGAIN}` };
    default:
      return errorState(error, values);
  }
}

/** Step 1: send a code to the number typed in. */
export async function requestPhoneCodeAction(
  _prev: ActionState,
  form: FormData,
): Promise<ActionState> {
  const next = nextOf(form);
  await requireLogin(next);
  const values = textValues(form, ['phone']);
  const phone = IndianMobile.safeParse(values.phone ?? '');
  if (!phone.success) {
    return {
      status: 'error',
      values,
      fieldErrors: {
        phone: 'Enter a 10-digit Indian mobile number that starts with 6, 7, 8 or 9.',
      },
      at: now(),
    };
  }
  const res = await api('/api/me/phone/verification', {
    method: 'POST',
    body: { phone: phone.data },
    schema: PhoneChallenge,
    auth: 'required',
    canRefresh: true,
  });
  if (!res.ok) {
    if (res.error.status === 401)
      redirect(`/login?next=${encodeURIComponent(verifyPhoneHref(next))}`);
    if (res.error.reason === 'PHONE_ALREADY_VERIFIED') redirect(next);
    return phoneError(res.error, values);
  }
  // The page now shows the code step for the pending code.
  redirect(verifyPhoneHref(next));
}

/** Sends a new code to the pending number (the browser only ever has the masked number). */
export async function resendPhoneCodeAction(
  _prev: ActionState,
  form: FormData,
): Promise<ActionState> {
  const next = nextOf(form);
  await requireLogin(next);
  const res = await api('/api/me/phone/verification/resend', {
    method: 'POST',
    schema: PhoneChallenge,
    auth: 'required',
    canRefresh: true,
  });
  if (!res.ok) return phoneError(res.error);
  // Re-renders the page with the new expiry and resend time.
  revalidatePath('/verify-phone');
  return {
    status: 'success',
    message: `We sent a new code to ${res.data.maskedPhone}.`,
    at: now(),
  };
}

/** Step 2: check the code, refresh the session (new token carries pv) and go back. */
export async function confirmPhoneCodeAction(
  _prev: ActionState,
  form: FormData,
): Promise<ActionState> {
  const next = nextOf(form);
  await requireLogin(next);
  const parsed = PhoneVerificationConfirm.safeParse({ code: String(form.get('code') ?? '') });
  if (!parsed.success) {
    return {
      status: 'error',
      fieldErrors: { code: 'Enter the 6-digit code from the text message.' },
      at: now(),
    };
  }
  const res = await api('/api/me/phone/verification/confirm', {
    method: 'POST',
    body: parsed.data,
    schema: UserDto,
    auth: 'required',
    canRefresh: true,
  });
  if (!res.ok) return phoneError(res.error);
  // Groups reads the pv claim from the access token, so get a fresh one now.
  const refreshed = await refreshFromCookie();
  revalidatePath('/', 'layout');
  if (!refreshed) redirect(`/login?next=${encodeURIComponent(next)}`);
  redirect(next);
}
