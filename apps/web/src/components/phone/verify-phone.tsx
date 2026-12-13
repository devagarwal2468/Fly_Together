'use client';

import Link from 'next/link';
import { useActionState } from 'react';
import {
  confirmPhoneCodeAction,
  requestPhoneCodeAction,
  resendPhoneCodeAction,
} from '@/lib/actions/phone';
import { idle } from '@/lib/actions/state';
import { formatTimeOfDay } from '@/lib/format';
import { useNow } from '@/lib/hooks/use-now';
import { formatWait, secondsUntil, verifyPhoneHref } from '@/lib/phone-verification';
import { Alert } from '@/components/ui/alert';
import { Button } from '@/components/ui/button';
import { Field, fieldAria, Input, PhoneInput } from '@/components/ui/field';

/**
 * Phone verification (F6), two small forms. Messages appear in a polite live region; field errors
 * are tied to their input with aria-describedby. Only the masked number is ever shown.
 */

/** Step 1: the number. */
export function PhoneNumberForm({ next }: { next: string }) {
  const [state, action, pending] = useActionState(requestPhoneCodeAction, idle);
  const fe = state.fieldErrors ?? {};
  return (
    <form action={action} className="space-y-5" noValidate>
      <input type="hidden" name="next" value={next} />
      <div aria-live="polite">
        {state.status === 'error' && state.message ? (
          <Alert tone="danger">{state.message}</Alert>
        ) : null}
      </div>
      <Field
        id="verify-phone-number"
        label="Mobile number"
        hint="Indian mobile numbers only. We send one text message with a 6-digit code."
        error={fe.phone}
      >
        <PhoneInput
          {...fieldAria('verify-phone-number', { hint: true, error: fe.phone })}
          name="phone"
          required
          maxLength={14}
          defaultValue={state.values?.phone ?? ''}
        />
      </Field>
      <Button type="submit" variant="primary" size="lg" block loading={pending}>
        Send code
      </Button>
    </form>
  );
}

/** Step 2: the code, with a resend countdown from the server's real resend time. */
export function PhoneCodeForm({
  next,
  maskedPhone,
  expiresAt,
  resendAvailableAt,
  demoCode,
}: {
  next: string;
  maskedPhone: string;
  expiresAt: string;
  resendAvailableAt: string;
  /** Public demo deployments only: no SMS is sent, so identity returns the code to show. */
  demoCode?: string | undefined;
}) {
  const [state, action, pending] = useActionState(confirmPhoneCodeAction, idle);
  const [resent, resendAction, resending] = useActionState(resendPhoneCodeAction, idle);
  const now = useNow(1000);
  const wait = secondsUntil(resendAvailableAt, now);
  const canResend = wait === 0 && !resending;
  const fe = state.fieldErrors ?? {};
  // The newest result wins: a resend after a wrong code replaces the old message.
  const latest = (resent.at ?? 0) > (state.at ?? 0) ? resent : state;

  return (
    <div className="space-y-5">
      {demoCode ? (
        <Alert tone="info" title="Demo site: no text message is sent">
          Your code is <strong className="font-mono tracking-widest">{demoCode}</strong>. On the
          real service it arrives by SMS.
        </Alert>
      ) : null}
      <p className="text-sm text-gray-700">
        We sent a 6-digit code to <strong className="text-navy-950">{maskedPhone}</strong>. It works
        until {formatTimeOfDay(expiresAt)} IST.
      </p>
      <div aria-live="polite">
        {latest.status === 'error' && latest.message ? (
          <Alert tone="danger">{latest.message}</Alert>
        ) : latest.status === 'success' && latest.message ? (
          <Alert tone="success">{latest.message}</Alert>
        ) : null}
      </div>
      <form action={action} className="space-y-5" noValidate>
        <input type="hidden" name="next" value={next} />
        <Field
          id="verify-phone-code"
          label="6-digit code"
          hint="You can paste it. Your phone may also offer to fill it in."
          error={fe.code}
        >
          <Input
            {...fieldAria('verify-phone-code', { hint: true, error: fe.code })}
            name="code"
            inputMode="numeric"
            autoComplete="one-time-code"
            pattern="[0-9]*"
            maxLength={6}
            required
            className="font-mono text-lg tracking-[0.3em]"
          />
        </Field>
        <Button type="submit" variant="accent" size="lg" block loading={pending}>
          Verify
        </Button>
      </form>
      <div className="flex flex-col items-center gap-2 sm:flex-row sm:justify-between">
        <form action={resendAction}>
          <input type="hidden" name="next" value={next} />
          <Button type="submit" variant="ghost" size="sm" disabled={!canResend} loading={resending}>
            {wait ? `Resend code in ${formatWait(wait)}` : 'Resend code'}
          </Button>
        </form>
        <Link
          href={verifyPhoneHref(next, { change: true })}
          className="text-sm font-semibold text-navy-600 underline underline-offset-2"
        >
          Use a different number
        </Link>
      </div>
      {/* Announces only the moment a resend becomes possible, not every tick. */}
      <p className="sr-only" aria-live="polite">
        {wait === 0 ? 'You can ask for a new code now.' : ''}
      </p>
    </div>
  );
}
