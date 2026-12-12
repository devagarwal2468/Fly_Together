'use client';

import { useActionState, useState } from 'react';
import { Button } from '@/components/ui/button';
import { Dialog, DialogClose } from '@/components/ui/dialog';
import { Field, Input, Textarea, fieldAria } from '@/components/ui/field';
import { Money } from '@/components/ui/money';
import { addQuoteAction } from '@/lib/actions/admin';
import { idle } from '@/lib/actions/state';
import { formatDeadline, parseRupeesToPaise } from '@/lib/format';
import { istLocalToIso } from './admin-format';
import { useActionToast } from './use-action-toast';

/**
 * Admin enters the airline's offer exactly as received: rupees in, paise stored; times in IST.
 * Publishing asks for confirmation with the per-seat fare and validity.
 */
export function QuoteForm({ groupId }: { groupId: string }) {
  const [state, action, pending] = useActionState(addQuoteAction.bind(null, groupId), idle);
  const [confirm, setConfirm] = useState<{ fare: number | null; validUntil: string } | null>(null);
  const [formEl, setFormEl] = useState<HTMLFormElement | null>(null);
  useActionToast(state);
  const e = state.fieldErrors ?? {};
  const v = state.values ?? {};
  // Keep typed values after a failed submit; clear after success.
  const d = (k: string) => (state.status === 'error' ? (v[k] ?? '') : undefined);
  const formKey = state.status === 'success' ? `ok-${state.at}` : 'form';

  const text = (
    id: string,
    name: string,
    label: string,
    opts: {
      hint?: string;
      optional?: boolean;
      type?: string;
      inputMode?: 'decimal' | 'numeric';
    } = {},
  ) => (
    <Field id={id} label={label} optional={opts.optional} hint={opts.hint} error={e[name]}>
      <Input
        {...fieldAria(id, { hint: Boolean(opts.hint), error: e[name] })}
        name={name}
        type={opts.type ?? 'text'}
        inputMode={opts.inputMode}
        defaultValue={d(name)}
      />
    </Field>
  );

  return (
    <>
      <form
        key={formKey}
        ref={setFormEl}
        action={action}
        noValidate
        className="space-y-4"
        onSubmit={(ev) => {
          if (confirm) return; // confirmed submit
          ev.preventDefault();
          const fd = new FormData(ev.currentTarget);
          setConfirm({
            fare: parseRupeesToPaise(String(fd.get('farePerSeat') ?? '')),
            validUntil: String(fd.get('validUntil') ?? ''),
          });
        }}
      >
        <div className="grid gap-4 sm:grid-cols-2">
          {text('q-airline', 'airline', 'Airline')}
          {text('q-flightno', 'flightNumber', 'Flight number', {
            optional: true,
            hint: 'e.g. 6E 2134',
          })}
        </div>
        {text('q-details', 'flightDetails', 'Flight details', {
          optional: true,
          hint: 'Departure and arrival times, as quoted.',
        })}
        <div className="grid gap-4 sm:grid-cols-3 xl:grid-cols-2">
          {text('q-fare', 'farePerSeat', 'Fare per seat (₹)', {
            inputMode: 'decimal',
            hint: 'All-inclusive airline fare.',
          })}
          {text('q-base', 'baseFarePerSeat', 'Base fare per seat (₹)', {
            optional: true,
            inputMode: 'decimal',
          })}
          {text('q-taxes', 'taxesAndFeesPerSeat', 'Taxes and fees per seat (₹)', {
            optional: true,
            inputMode: 'decimal',
          })}
        </div>
        <div className="grid gap-4 sm:grid-cols-2">
          {text('q-deposit', 'depositPercent', 'Deposit (% of fare)', {
            optional: true,
            inputMode: 'decimal',
          })}
          {text('q-seats', 'seatsOffered', 'Seats offered', {
            optional: true,
            inputMode: 'numeric',
          })}
        </div>
        <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-1">
          {text('q-valid', 'validUntil', 'Valid until', { type: 'datetime-local', hint: 'IST' })}
          {text('q-balance', 'balanceDueAt', 'Balance due', {
            type: 'datetime-local',
            optional: true,
            hint: 'IST',
          })}
          {text('q-names', 'nameSubmissionDeadline', 'Names needed by', {
            type: 'datetime-local',
            optional: true,
            hint: 'IST',
          })}
        </div>
        <Field id="q-conditions" label="Fare conditions" optional error={e.conditions}>
          <Textarea
            {...fieldAria('q-conditions', { error: e.conditions })}
            name="conditions"
            maxLength={2000}
            rows={3}
            defaultValue={d('conditions')}
          />
        </Field>
        <Field id="q-cancel" label="Cancellation terms" optional error={e.cancellationTerms}>
          <Textarea
            {...fieldAria('q-cancel', { error: e.cancellationTerms })}
            name="cancellationTerms"
            maxLength={2000}
            rows={3}
            defaultValue={d('cancellationTerms')}
          />
        </Field>
        {text('q-best', 'bestIndividualFareAtQuote', 'Best individual fare at quote time (₹)', {
          optional: true,
          inputMode: 'decimal',
          hint: 'Logged next to the quote to test whether group fares actually save money.',
        })}
        {state.status === 'error' && state.message ? (
          <p role="alert" className="text-sm font-medium text-danger-700">
            {state.message}
          </p>
        ) : null}
        <Button type="submit" variant="primary" loading={pending}>
          Publish quote
        </Button>
      </form>
      <Dialog
        open={confirm !== null}
        onOpenChange={(o) => {
          if (!o) setConfirm(null);
        }}
        title="Publish this quote to members?"
        description="Every active member is notified and asked to confirm or decline."
      >
        <dl className="space-y-2 rounded-lg bg-gray-50 p-4 text-sm">
          <div className="flex justify-between gap-4">
            <dt className="text-gray-600">Fare per seat</dt>
            <dd>
              {confirm?.fare ? (
                <Money amount={confirm.fare} kind="plain" size="sm" />
              ) : (
                'Not entered'
              )}
            </dd>
          </div>
          <div className="flex justify-between gap-4">
            <dt className="text-gray-600">Valid until</dt>
            <dd className="font-medium text-navy-900">
              {confirm?.validUntil
                ? istLocalToIso(confirm.validUntil)
                  ? formatDeadline(istLocalToIso(confirm.validUntil)!)
                  : confirm.validUntil.replace('T', ', ')
                : 'Not entered'}
            </dd>
          </div>
        </dl>
        <div className="mt-5 flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
          <DialogClose>
            <Button variant="secondary">Back to form</Button>
          </DialogClose>
          <Button
            variant="primary"
            onClick={() => {
              formEl?.requestSubmit();
              setConfirm(null);
            }}
          >
            Publish quote
          </Button>
        </div>
      </Dialog>
    </>
  );
}
