'use client';

import Link from 'next/link';
import { useActionState } from 'react';
import { registerAction } from '@/lib/actions/auth';
import { idle } from '@/lib/actions/state';
import { PASSWORD_MAX, PASSWORD_MIN } from '@/lib/auth-rules';
import { Alert } from '@/components/ui/alert';
import { Button } from '@/components/ui/button';
import { Field, FieldError, fieldAria, Input, PhoneInput } from '@/components/ui/field';
import { PasswordInput } from './password-input';

export function RegisterForm({ next }: { next: string }) {
  const [state, action, pending] = useActionState(registerAction, idle);
  const fe = state.fieldErrors ?? {};
  const v = state.values ?? {};
  return (
    <form action={action} className="space-y-5" noValidate>
      <input type="hidden" name="next" value={next} />
      {state.status === 'error' && state.message ? (
        <Alert tone="danger" role="alert">
          {state.message}
        </Alert>
      ) : null}
      <Field
        id="reg-name"
        label="Full name"
        error={fe.name}
        hint="As you would like other members and our team to address you."
      >
        <Input
          {...fieldAria('reg-name', { hint: true, error: fe.name })}
          name="name"
          autoComplete="name"
          required
          defaultValue={v.name ?? ''}
        />
      </Field>
      <Field id="reg-email" label="Email" error={fe.email}>
        <Input
          {...fieldAria('reg-email', { error: fe.email })}
          name="email"
          type="email"
          inputMode="email"
          autoComplete="email"
          required
          defaultValue={v.email ?? ''}
        />
      </Field>
      <Field
        id="reg-password"
        label="Password"
        error={fe.password}
        hint={`At least ${PASSWORD_MIN} characters (up to ${PASSWORD_MAX}). No special characters required: a few unrelated words make a strong, memorable password. It must not contain the part of your email before the @. Pasting from a password manager is fine.`}
      >
        <PasswordInput
          {...fieldAria('reg-password', { hint: true, error: fe.password })}
          name="password"
          autoComplete="new-password"
          minLength={PASSWORD_MIN}
          maxLength={PASSWORD_MAX}
          required
        />
      </Field>
      <Field
        id="reg-phone"
        label="Mobile number"
        optional
        error={fe.phone}
        hint="Used only by our team to reach you about a group."
      >
        <PhoneInput
          {...fieldAria('reg-phone', { hint: true, error: fe.phone })}
          name="phone"
          defaultValue={v.phone ?? ''}
        />
      </Field>
      <div className="space-y-1.5 rounded-lg border border-gray-200 bg-gray-50 p-4">
        <div className="flex gap-3">
          <input
            id="reg-terms"
            name="acceptTerms"
            type="checkbox"
            required
            aria-invalid={fe.acceptTerms ? true : undefined}
            aria-describedby={fe.acceptTerms ? 'reg-terms-error' : 'reg-terms-desc'}
            className="mt-0.5 size-5 shrink-0 accent-navy-900"
          />
          <label htmlFor="reg-terms" className="text-sm leading-snug font-medium text-navy-900">
            I agree to the Terms of use and Privacy policy
          </label>
        </div>
        <p id="reg-terms-desc" className="pl-8 text-sm text-gray-600">
          Read the{' '}
          <Link
            href="/legal/terms"
            target="_blank"
            className="font-semibold text-navy-600 underline underline-offset-2"
          >
            Terms of use
          </Link>{' '}
          and{' '}
          <Link
            href="/legal/privacy"
            target="_blank"
            className="font-semibold text-navy-600 underline underline-offset-2"
          >
            Privacy policy
          </Link>
          . We record this consent; you can withdraw it later from your profile.
        </p>
        <div className="pl-8">
          <FieldError id="reg-terms-error">{fe.acceptTerms}</FieldError>
        </div>
      </div>
      <Button type="submit" variant="primary" size="lg" block loading={pending}>
        Create account
      </Button>
    </form>
  );
}
