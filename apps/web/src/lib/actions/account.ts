'use server';

import { cookies } from 'next/headers';
import { revalidatePath } from 'next/cache';
import { redirect } from 'next/navigation';
import { z } from 'zod';
import { IndianMobile, PersonName } from '@ft/contracts';
import { resolveCity } from '@ft/domain';
import { api } from '@/lib/server/api/client';
import { UserDto } from '@/lib/server/api/schemas';
import { errorState, textValues } from '@/lib/server/action-helpers';
import { clearedSessionCookieSpecs } from '@/lib/server/session-config';
import { getSession } from '@/lib/server/session';
import type { ActionState } from './state';

const now = () => Date.now();

async function requireLogin(next: string) {
  const s = await getSession();
  if (s.status === 'anonymous') redirect(`/login?next=${encodeURIComponent(next)}`);
}

export async function markNotificationReadAction(id: string): Promise<void> {
  await requireLogin('/dashboard/notifications');
  const safe = z
    .string()
    .min(1)
    .max(64)
    .regex(/^[A-Za-z0-9_-]+$/)
    .parse(id);
  await api(`/api/notifications/${safe}/read`, {
    method: 'POST',
    auth: 'required',
    canRefresh: true,
  });
  revalidatePath('/', 'layout');
}

export async function markAllNotificationsReadAction(_prev: ActionState): Promise<ActionState> {
  await requireLogin('/dashboard/notifications');
  const res = await api('/api/notifications/read-all', {
    method: 'POST',
    auth: 'required',
    canRefresh: true,
  });
  if (!res.ok) return errorState(res.error);
  revalidatePath('/', 'layout');
  return { status: 'success', message: 'All notifications marked as read.', at: now() };
}

export async function updateProfileAction(
  _prev: ActionState,
  form: FormData,
): Promise<ActionState> {
  await requireLogin('/dashboard/profile');
  const values = textValues(form, ['name', 'phone', 'homeCityCode']);
  const fieldErrors: Record<string, string> = {};
  const name = PersonName.safeParse(values.name ?? '');
  if (!name.success) fieldErrors.name = name.error.issues[0]?.message ?? 'Enter your name';
  // A verified number is not an editable field (it changes only through verification), so the
  // form omits it and the profile update leaves it alone.
  let phone: string | null | undefined = form.has('phone') ? null : undefined;
  if ((values.phone ?? '').trim()) {
    const p = IndianMobile.safeParse(values.phone);
    if (p.success) phone = p.data;
    else fieldErrors.phone = 'Enter a valid 10-digit Indian mobile number';
  }
  let homeCityCode: string | null = null;
  if ((values.homeCityCode ?? '').trim()) {
    const c = resolveCity(values.homeCityCode!);
    if (c) homeCityCode = c.code;
    else fieldErrors.homeCityCode = 'Choose a city from the list';
  }
  if (Object.keys(fieldErrors).length)
    return {
      status: 'error',
      values,
      fieldErrors,
      message: 'Some details need fixing.',
      at: now(),
    };
  const res = await api('/api/me', {
    method: 'PATCH',
    body: { name: name.success ? name.data : undefined, phone, homeCityCode },
    schema: UserDto,
    auth: 'required',
    canRefresh: true,
  });
  if (!res.ok) return errorState(res.error, values);
  revalidatePath('/', 'layout');
  return { status: 'success', message: 'Profile saved.', values, at: now() };
}

export async function withdrawConsentAction(
  purpose: string,
  _prev: ActionState,
): Promise<ActionState> {
  await requireLogin('/dashboard/profile');
  const safe = z
    .string()
    .min(1)
    .max(64)
    .regex(/^[a-z0-9_-]+$/i)
    .parse(purpose);
  const res = await api(`/api/me/consents/${safe}/withdraw`, {
    method: 'POST',
    auth: 'required',
    canRefresh: true,
  });
  if (!res.ok) return errorState(res.error);
  revalidatePath('/dashboard/profile');
  return { status: 'success', message: 'Consent withdrawn.', at: now() };
}

/** F8d: gives a withdrawn consent again (a new record; groups allows confirming again). */
export async function grantConsentAction(
  purpose: string,
  _prev: ActionState,
): Promise<ActionState> {
  await requireLogin('/dashboard/profile');
  const safe = z
    .string()
    .min(1)
    .max(64)
    .regex(/^[a-z0-9_-]+$/i)
    .parse(purpose);
  const res = await api(`/api/me/consents/${safe}/grant`, {
    method: 'POST',
    auth: 'required',
    canRefresh: true,
  });
  if (!res.ok) return errorState(res.error);
  revalidatePath('/dashboard/profile');
  return { status: 'success', message: 'Consent given.', at: now() };
}

export async function deleteAccountAction(
  _prev: ActionState,
  form: FormData,
): Promise<ActionState> {
  await requireLogin('/dashboard/profile');
  const password = String(form.get('password') ?? '');
  if (!password)
    return {
      status: 'error',
      fieldErrors: { password: 'Enter your password to confirm' },
      at: now(),
    };
  const res = await api('/api/me', {
    method: 'DELETE',
    body: { password },
    auth: 'required',
    canRefresh: true,
  });
  if (!res.ok) {
    if (res.error.status === 401 || res.error.status === 403) {
      return {
        status: 'error',
        fieldErrors: { password: 'That password is not correct' },
        at: now(),
      };
    }
    return errorState(res.error);
  }
  const jar = await cookies();
  for (const c of clearedSessionCookieSpecs()) jar.set(c);
  redirect('/?account=deleted');
}
