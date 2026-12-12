'use client';

import Link from 'next/link';
import { useActionState, useEffect, useState } from 'react';
import {
  deleteAccountAction,
  grantConsentAction,
  updateProfileAction,
  withdrawConsentAction,
} from '@/lib/actions/account';
import { idle, type ActionState } from '@/lib/actions/state';
import { CityCombobox } from '@/components/search/city-combobox';
import { Alert } from '@/components/ui/alert';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Dialog, DialogClose } from '@/components/ui/dialog';
import { Field, fieldAria, Input, PhoneInput } from '@/components/ui/field';
import { useToast } from '@/components/ui/toast';
import { verifyPhoneHref } from '@/lib/phone-verification';

const localPhone = (p: string | null) => (p ? p.replace(/^\+91/, '') : '');

export function ProfileForm({
  initial,
}: {
  initial: {
    name: string;
    email: string;
    phone: string | null;
    /** Set (masked, e.g. "+91 98xxxxxx10") only when the number is verified. */
    verifiedPhoneMasked: string | null;
    homeCityCode: string | null;
  };
}) {
  const toast = useToast();
  const [state, action, pending] = useActionState(updateProfileAction, idle);
  const [city, setCity] = useState<string | null>(initial.homeCityCode);
  useEffect(() => {
    if (state.status === 'success') toast({ tone: 'success', title: 'Profile saved' });
  }, [state.at, state.status, toast]);
  const v = state.values ?? {};
  const fe = state.fieldErrors ?? {};
  return (
    <form action={action} className="space-y-5" noValidate>
      {state.status === 'error' && state.message ? (
        <Alert tone="danger" role="alert">
          {state.message}
        </Alert>
      ) : null}
      <Field
        id="profile-name"
        label="Full name"
        hint="As on your government photo ID."
        error={fe.name}
      >
        <Input
          name="name"
          autoComplete="name"
          defaultValue={v.name ?? initial.name}
          required
          maxLength={100}
          {...fieldAria('profile-name', { hint: true, error: fe.name })}
        />
      </Field>
      <Field id="profile-email" label="Email" hint="Email changes are not available in this MVP.">
        <Input
          value={initial.email}
          readOnly
          disabled
          {...fieldAria('profile-email', { hint: true })}
        />
      </Field>
      {initial.verifiedPhoneMasked ? (
        // A verified number changes only by verifying the new one (F6); shown masked.
        <div className="space-y-1.5">
          <p className="text-sm font-semibold text-navy-900">Mobile number</p>
          <div className="flex flex-wrap items-center gap-3">
            <span className="font-medium text-navy-950">{initial.verifiedPhoneMasked}</span>
            <Badge tone="success">Verified</Badge>
            <Link
              href={verifyPhoneHref('/dashboard/profile', { change: true })}
              className="text-sm font-semibold text-navy-600 underline underline-offset-2"
            >
              Change number
            </Link>
          </div>
        </div>
      ) : (
        <Field
          id="profile-phone"
          label="Mobile number"
          optional
          error={fe.phone}
          hint={
            <>
              Not verified yet. You need a verified number to start or join a group.{' '}
              <Link
                href={verifyPhoneHref('/dashboard/profile')}
                className="font-semibold text-navy-600 underline underline-offset-2"
              >
                Verify a number
              </Link>
            </>
          }
        >
          <PhoneInput
            name="phone"
            defaultValue={v.phone ?? localPhone(initial.phone)}
            maxLength={14}
            {...fieldAria('profile-phone', { hint: true, error: fe.phone })}
          />
        </Field>
      )}
      <div className="space-y-1.5">
        <CityCombobox
          label="Home city"
          name="homeCityCode"
          value={city}
          onChange={setCity}
          error={fe.homeCityCode}
        />
        <p className="text-sm text-gray-600">Used to suggest groups flying from or to your city.</p>
      </div>
      <Button type="submit" variant="primary" loading={pending}>
        Save profile
      </Button>
    </form>
  );
}

export function WithdrawConsentButton({ purpose, label }: { purpose: string; label: string }) {
  const toast = useToast();
  const [state, action, pending] = useActionState(async (prev: ActionState) => {
    const r = await withdrawConsentAction(purpose, prev);
    if (r.status === 'success')
      toast({ tone: 'success', title: 'Consent withdrawn', description: label });
    return r;
  }, idle);
  return (
    <form action={action} className="shrink-0">
      <Button
        type="submit"
        variant="secondary"
        size="sm"
        loading={pending}
        aria-label={`Withdraw consent: ${label}`}
      >
        Withdraw
      </Button>
      {state.status === 'error' && state.message ? (
        <p role="alert" className="mt-1 text-sm text-danger-700">
          {state.message}
        </p>
      ) : null}
    </form>
  );
}

export function GrantConsentButton({ purpose, label }: { purpose: string; label: string }) {
  const toast = useToast();
  const [state, action, pending] = useActionState(async (prev: ActionState) => {
    const r = await grantConsentAction(purpose, prev);
    if (r.status === 'success')
      toast({ tone: 'success', title: 'Consent given', description: label });
    return r;
  }, idle);
  return (
    <form action={action} className="shrink-0">
      <Button
        type="submit"
        variant="secondary"
        size="sm"
        loading={pending}
        aria-label={`Give consent again: ${label}`}
      >
        Give consent again
      </Button>
      {state.status === 'error' && state.message ? (
        <p role="alert" className="mt-1 text-sm text-danger-700">
          {state.message}
        </p>
      ) : null}
    </form>
  );
}

export function DeleteAccount() {
  const [open, setOpen] = useState(false);
  const [state, action, pending] = useActionState(deleteAccountAction, idle);
  const err = state.fieldErrors?.password;
  return (
    <Dialog
      open={open}
      onOpenChange={setOpen}
      trigger={<Button variant="danger">Delete my account</Button>}
      title="Delete your account?"
      description="You will leave every open group and lose access to your notifications. Some booking records may be kept where the law requires it (see the Privacy policy). This cannot be undone."
    >
      <form action={action} className="space-y-4">
        {state.status === 'error' && state.message ? (
          <Alert tone="danger" role="alert">
            {state.message}
          </Alert>
        ) : null}
        <Field id="delete-password" label="Your password" error={err}>
          <Input
            type="password"
            name="password"
            autoComplete="current-password"
            required
            {...fieldAria('delete-password', { error: err })}
          />
        </Field>
        <div className="flex flex-col-reverse gap-3 sm:flex-row sm:justify-end">
          <DialogClose>
            <Button variant="secondary">Keep my account</Button>
          </DialogClose>
          <Button type="submit" variant="danger" loading={pending}>
            Yes, delete account
          </Button>
        </div>
      </form>
    </Dialog>
  );
}
