'use client';

import { useActionState } from 'react';
import { respondToQuoteAction } from '@/lib/actions/groups';
import { idle, type ActionState } from '@/lib/actions/state';
import { Alert } from '@/components/ui/alert';
import { Button } from '@/components/ui/button';
import { Field, FieldError, fieldAria, Input } from '@/components/ui/field';
import { useToast } from '@/components/ui/toast';

/**
 * Confirm or decline an airline quote (requirement R4). One name per seat, exactly as on
 * government photo ID, plus an explicit confirmation checkbox that is never pre-ticked.
 */
export function QuoteResponseForm({
  groupId,
  seats,
  nameDeadline,
}: {
  groupId: string;
  seats: number;
  nameDeadline?: string | null;
}) {
  const toast = useToast();
  const [state, action, pending] = useActionState(async (prev: ActionState, fd: FormData) => {
    const r = await respondToQuoteAction(groupId, seats, prev, fd);
    if (r.status === 'success')
      toast({ tone: 'success', title: 'Response recorded', description: r.message });
    return r;
  }, idle);
  const fe = state.fieldErrors ?? {};
  return (
    <form action={action} className="space-y-5" noValidate>
      {state.status === 'error' && state.message ? (
        <Alert tone="danger" role="alert">
          {state.message}
        </Alert>
      ) : null}
      <fieldset className="space-y-4">
        <legend className="text-sm font-semibold text-navy-950">Passenger names</legend>
        <p className="text-sm text-gray-600">
          Exactly as printed on the Aadhaar, passport or other government photo ID each traveller
          will show at the airport. Airlines usually do not allow name changes after names are
          submitted
          {nameDeadline ? ` (names are needed by ${nameDeadline})` : ''}.
        </p>
        {Array.from({ length: seats }, (_, i) => {
          const id = `pax-${groupId}-${i}`;
          const err = fe[`passenger-${i}`];
          return (
            <Field
              key={i}
              id={id}
              label={`Passenger ${i + 1} full name (as on government ID)`}
              error={err}
            >
              <Input
                {...fieldAria(id, { error: err })}
                name={`passenger-${i}`}
                autoComplete={i === 0 ? 'name' : 'off'}
                autoCapitalize="words"
                defaultValue={state.values?.[`passenger-${i}`] ?? ''}
              />
            </Field>
          );
        })}
      </fieldset>
      <div className="rounded-lg border border-gray-200 bg-gray-50 p-4">
        <div className="flex gap-3">
          <input
            id={`names-ok-${groupId}`}
            name="namesMatchGovernmentId"
            type="checkbox"
            aria-invalid={fe.namesMatchGovernmentId ? true : undefined}
            aria-describedby={fe.namesMatchGovernmentId ? `names-ok-${groupId}-error` : undefined}
            className="mt-0.5 size-5 shrink-0 accent-navy-900"
          />
          <label
            htmlFor={`names-ok-${groupId}`}
            className="text-sm leading-snug font-medium text-navy-900"
          >
            The names above exactly match each traveller&apos;s government photo ID
          </label>
        </div>
        <div className="mt-1 pl-8">
          <FieldError id={`names-ok-${groupId}-error`}>{fe.namesMatchGovernmentId}</FieldError>
        </div>
      </div>
      <div className="flex flex-col gap-3">
        <Button
          type="submit"
          name="decision"
          value="CONFIRM"
          variant="accent"
          size="lg"
          block
          loading={pending}
        >
          Confirm my seats
        </Button>
        <Button
          type="submit"
          name="decision"
          value="REJECT"
          variant="secondary"
          block
          disabled={pending}
        >
          Decline quote
        </Button>
      </div>
      <p className="text-xs text-gray-600">
        This MVP records your decision only. No payment is taken and no ticket is issued.
      </p>
    </form>
  );
}
