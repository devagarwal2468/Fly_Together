'use server';

import { cookies } from 'next/headers';
import { redirect } from 'next/navigation';
import { z } from 'zod';
import { Email, IndianMobile, LoginInput, PersonName } from '@ft/contracts';
import { api } from '@/lib/server/api/client';
import { AuthResult } from '@/lib/server/api/schemas';
import { errorState, textValues, zodFieldErrors } from '@/lib/server/action-helpers';
import {
  clearedSessionCookieSpecs,
  COOKIE_NAMES,
  sessionCookieSpecs,
} from '@/lib/server/session-config';
import { safeNextPath } from '@/lib/safe-path';
import { PASSWORD_MAX, PASSWORD_MIN } from '@/lib/auth-rules';
import type { ActionState } from './state';

const Password = z
  .string()
  .min(PASSWORD_MIN, `Use at least ${PASSWORD_MIN} characters`)
  .max(PASSWORD_MAX, `Use at most ${PASSWORD_MAX} characters`);

const RegisterForm = z.object({
  name: PersonName,
  email: Email,
  password: Password,
  phone: z
    .string()
    .trim()
    .transform((v) => (v === '' ? undefined : v))
    .pipe(IndianMobile.optional()),
  acceptTerms: z.literal('on', { error: 'Please accept the Terms and Privacy Policy to continue' }),
});

async function storeSession(tokens: z.infer<typeof AuthResult>) {
  const jar = await cookies();
  for (const c of sessionCookieSpecs(tokens)) jar.set(c);
}

export async function loginAction(_prev: ActionState, form: FormData): Promise<ActionState> {
  const values = textValues(form, ['email']);
  const parsed = LoginInput.safeParse({ email: form.get('email'), password: form.get('password') });
  if (!parsed.success) {
    return {
      status: 'error',
      values,
      fieldErrors: zodFieldErrors(parsed.error),
      message: 'Check your email and password.',
      at: Date.now(),
    };
  }
  const res = await api('/api/auth/login', {
    method: 'POST',
    body: parsed.data,
    schema: AuthResult,
  });
  if (!res.ok) {
    if (res.error.status === 401) {
      // Same message for unknown email and wrong password (no account enumeration).
      return {
        status: 'error',
        values,
        message: 'That email and password do not match an account.',
        at: Date.now(),
      };
    }
    if (res.error.status === 429) {
      return {
        status: 'error',
        values,
        message: 'Too many sign-in attempts. Please wait a few minutes and try again.',
        at: Date.now(),
      };
    }
    return errorState(res.error, values);
  }
  await storeSession(res.data);
  redirect(
    safeNextPath(form.get('next'), res.data.user.role === 'ADMIN' ? '/admin' : '/dashboard'),
  );
}

export async function registerAction(_prev: ActionState, form: FormData): Promise<ActionState> {
  const values = textValues(form, ['name', 'email', 'phone']);
  const parsed = RegisterForm.safeParse({
    name: form.get('name') ?? '',
    email: form.get('email') ?? '',
    password: form.get('password') ?? '',
    phone: form.get('phone') ?? '',
    acceptTerms: form.get('acceptTerms') ?? undefined,
  });
  if (!parsed.success) {
    return {
      status: 'error',
      values,
      fieldErrors: zodFieldErrors(parsed.error),
      message: 'Some details need fixing.',
      at: Date.now(),
    };
  }
  const { name, email, password, phone } = parsed.data;
  const res = await api('/api/auth/register', {
    method: 'POST',
    body: { name, email, password, phone, acceptTerms: true },
    schema: AuthResult,
  });
  if (!res.ok) {
    if (res.error.status === 409) {
      return {
        status: 'error',
        values,
        message:
          'We could not create an account with these details. If you already have one, sign in instead.',
        at: Date.now(),
      };
    }
    return errorState(res.error, values);
  }
  await storeSession(res.data);
  redirect(safeNextPath(form.get('next'), '/dashboard'));
}

export async function logoutAction(): Promise<void> {
  const jar = await cookies();
  const refreshToken = jar.get(COOKIE_NAMES.refresh)?.value;
  if (refreshToken) {
    // Best effort: revoke server-side, then always clear the cookies.
    await api('/api/auth/logout', { method: 'POST', body: { refreshToken } });
  }
  for (const c of clearedSessionCookieSpecs()) jar.set(c);
  redirect('/');
}
