'use client';

import { useActionState } from 'react';
import { Button } from '@/components/ui/button';
import { Checkbox, Field, Input, fieldAria } from '@/components/ui/field';
import { updateGroupAction } from '@/lib/actions/admin';
import { idle } from '@/lib/actions/state';
import { paiseToRupeeInput } from '@/lib/format';
import { isoToIstLocal } from './admin-format';
import { useActionToast } from './use-action-toast';

export interface EditableGroup {
  id: string;
  title: string;
  minGroupSize: number;
  targetSize: number;
  estimatedIndividualFare: number | null;
  individualFareBasis: string | null;
  individualFareObservedAt: string | null;
  targetGroupFare: number | null;
  bookingDeadline: string;
  isDemo: boolean;
}

/** Estimates are always saved with their basis so the public Estimate badge can state it. */
export function GroupEditForm({ group }: { group: EditableGroup }) {
  const [state, action, pending] = useActionState(updateGroupAction.bind(null, group.id), idle);
  useActionToast(state);
  const e = state.fieldErrors ?? {};
  const v = state.values ?? {};
  const val = (k: string, fallback: string) => (k in v ? v[k] : fallback);
  return (
    <form action={action} className="space-y-4" noValidate>
      <Field id="g-title" label="Title" error={e.title}>
        <Input
          {...fieldAria('g-title', { error: e.title })}
          name="title"
          defaultValue={val('title', group.title)}
          required
          maxLength={80}
        />
      </Field>
      <div className="grid grid-cols-2 gap-4">
        <Field id="g-min" label="Minimum group size" error={e.minGroupSize}>
          <Input
            {...fieldAria('g-min', { error: e.minGroupSize })}
            name="minGroupSize"
            type="number"
            inputMode="numeric"
            min={2}
            max={500}
            defaultValue={val('minGroupSize', String(group.minGroupSize))}
          />
        </Field>
        <Field id="g-target" label="Target size" error={e.targetSize}>
          <Input
            {...fieldAria('g-target', { error: e.targetSize })}
            name="targetSize"
            type="number"
            inputMode="numeric"
            min={2}
            max={500}
            defaultValue={val('targetSize', String(group.targetSize))}
          />
        </Field>
      </div>
      <fieldset className="space-y-4 rounded-lg border border-gray-200 p-4">
        <legend className="px-1 text-sm font-semibold text-navy-900">Solo-fare estimate</legend>
        <Field
          id="g-ind"
          label="Estimated individual fare (₹ per person)"
          optional
          hint="Leave empty to show “No estimate yet”."
          error={e.estimatedIndividualFare}
        >
          <Input
            {...fieldAria('g-ind', { hint: true, error: e.estimatedIndividualFare })}
            name="estimatedIndividualFare"
            inputMode="decimal"
            defaultValue={val(
              'estimatedIndividualFare',
              paiseToRupeeInput(group.estimatedIndividualFare),
            )}
          />
        </Field>
        <Field
          id="g-basis"
          label="Basis of the estimate"
          optional
          hint="Shown to travellers, e.g. “Lowest economy fare seen on the airline site for this date”."
          error={e.individualFareBasis}
        >
          <Input
            {...fieldAria('g-basis', { hint: true, error: e.individualFareBasis })}
            name="individualFareBasis"
            maxLength={200}
            defaultValue={val('individualFareBasis', group.individualFareBasis ?? '')}
          />
        </Field>
        <Field
          id="g-observed"
          label="Date the fare was checked"
          optional
          error={e.individualFareObservedAt}
        >
          <Input
            {...fieldAria('g-observed', { error: e.individualFareObservedAt })}
            name="individualFareObservedAt"
            type="date"
            defaultValue={val(
              'individualFareObservedAt',
              group.individualFareObservedAt?.slice(0, 10) ?? '',
            )}
          />
        </Field>
      </fieldset>
      <Field
        id="g-groupfare"
        label="Target group fare (₹ per seat)"
        optional
        hint="An estimate until an airline quotes."
        error={e.targetGroupFare}
      >
        <Input
          {...fieldAria('g-groupfare', { hint: true, error: e.targetGroupFare })}
          name="targetGroupFare"
          inputMode="decimal"
          defaultValue={val('targetGroupFare', paiseToRupeeInput(group.targetGroupFare))}
        />
      </Field>
      <Field id="g-deadline" label="Joining deadline (IST)" error={e.bookingDeadline}>
        <Input
          {...fieldAria('g-deadline', { error: e.bookingDeadline })}
          name="bookingDeadline"
          type="datetime-local"
          defaultValue={val('bookingDeadline', isoToIstLocal(group.bookingDeadline))}
        />
      </Field>
      <Checkbox
        id="g-demo"
        name="isDemo"
        defaultChecked={group.isDemo}
        label="Demo data"
        description="Shows a “Demo data” label everywhere this group appears."
      />
      {state.status === 'error' && state.message ? (
        <p role="alert" className="text-sm font-medium text-danger-700">
          {state.message}
        </p>
      ) : null}
      <Button type="submit" variant="primary" loading={pending}>
        Save group details
      </Button>
    </form>
  );
}
