'use client';

import { MAX_SEATS_PER_BOOKING } from '@ft/domain';
import { ArrowRight, PlaneLanding, PlaneTakeoff } from 'lucide-react';
import Link from 'next/link';
import { useActionState, useState, type ReactNode } from 'react';
import { createGroupAction } from '@/lib/actions/groups';
import { idle } from '@/lib/actions/state';
import { CityCombobox } from '@/components/search/city-combobox';
import { Alert } from '@/components/ui/alert';
import { Button } from '@/components/ui/button';
import { Checkbox, Field, fieldAria, Input, inputClasses, PhoneInput } from '@/components/ui/field';
import { Stepper } from '@/components/ui/stepper';
import { cn } from '@/lib/cn';
import { useNow } from '@/lib/hooks/use-now';
import { todayIst } from '@/lib/format';
import { verifyPhoneHref } from '@/lib/phone-verification';

const BOOKING_HORIZON_DAYS = 330;

export interface CreateDefaults {
  from?: string | null;
  to?: string | null;
  date?: string | null;
  seats?: number | null;
  phone?: string | null;
}

/** Rupee label whose ₹ renders in the display font (it carries the glyph; Inter's latin file does not). */
function Rs({ children }: { children: ReactNode }) {
  return (
    <>
      {children} (<span className="font-display">₹</span>)
    </>
  );
}

function Step({ n, title, children }: { n: number; title: string; children: ReactNode }) {
  return (
    <fieldset className="rounded-xl border border-gray-200 bg-white p-5 shadow-xs sm:p-6">
      <legend className="sr-only">{title}</legend>
      <div aria-hidden className="flex items-center gap-3">
        <span className="grid size-8 place-items-center rounded-full bg-navy-50 font-display text-sm font-bold text-navy-900 ring-1 ring-navy-100">
          {n}
        </span>
        <span className="font-display text-h4 text-navy-950">{title}</span>
      </div>
      <div className="mt-5 space-y-5">{children}</div>
    </fieldset>
  );
}

function RupeeField({
  id,
  name,
  label,
  hint,
  error,
  optional,
  defaultValue,
}: {
  id: string;
  name: string;
  label: ReactNode;
  hint: string;
  error?: string;
  optional?: boolean;
  defaultValue?: string;
}) {
  return (
    <Field id={id} label={label} hint={hint} error={error} optional={optional}>
      <div className="relative">
        <span
          aria-hidden
          className="pointer-events-none absolute top-1/2 left-3 -translate-y-1/2 font-display font-semibold text-gray-600"
        >
          ₹
        </span>
        <input
          {...fieldAria(id, { hint: true, error })}
          name={name}
          inputMode="decimal"
          autoComplete="off"
          defaultValue={defaultValue}
          className={cn(inputClasses, 'pl-7 font-display font-semibold tabular-nums')}
        />
      </div>
    </Field>
  );
}

export function CreateGroupForm({ defaults }: { defaults: CreateDefaults }) {
  const [state, action, pending] = useActionState(createGroupAction, idle);
  const v = state.values ?? {};
  const fe = state.fieldErrors ?? {};
  const [from, setFrom] = useState<string | null>(v.originCode ?? defaults.from ?? null);
  const [to, setTo] = useState<string | null>(v.destinationCode ?? defaults.to ?? null);
  const [seats, setSeats] = useState(Number(v.seats ?? defaults.seats ?? 1) || 1);
  const now = useNow(60 * 60_000);
  const minDate = now ? todayIst(now) : undefined;
  // The groups service's default booking horizon; the service still enforces its own setting.
  const maxDate = now
    ? todayIst(new Date(now.getTime() + BOOKING_HORIZON_DAYS * 86_400_000))
    : undefined;
  const sameCity = from && to && from === to ? "Choose a different city from 'From'" : undefined;
  const errorList = Object.entries(fe);

  return (
    <form action={action} noValidate className="space-y-6">
      {state.reason === 'MATCHING_GROUP_EXISTS' ? (
        <Alert
          tone="info"
          role="alert"
          title="A group for this route and date already exists — join it"
        >
          <p>{state.message}</p>
          <ul className="mt-2 space-y-1">
            {(state.groupIds?.length ? state.groupIds : []).map((id, i) => (
              <li key={id}>
                <Link href={`/groups/${id}`} className="inline-flex items-center gap-1">
                  View the existing group
                  {state.groupIds && state.groupIds.length > 1 ? ` ${i + 1}` : ''}
                  <ArrowRight aria-hidden className="size-4" />
                </Link>
              </li>
            ))}
          </ul>
        </Alert>
      ) : state.reason === 'PHONE_VERIFICATION_REQUIRED' ? (
        <Alert tone="info" role="alert" title={state.message}>
          <Link href={verifyPhoneHref('/groups/new')}>Verify your mobile number</Link>, then come
          back to start your group.
        </Alert>
      ) : state.status === 'error' && state.message ? (
        <Alert tone="danger" role="alert" title={state.message}>
          {errorList.length ? (
            <ul className="list-disc pl-4">
              {errorList.map(([k, m]) => (
                <li key={k}>{m}</li>
              ))}
            </ul>
          ) : null}
        </Alert>
      ) : null}

      <Step n={1} title="Route and dates">
        <div className="grid gap-5 sm:grid-cols-2">
          <CityCombobox
            label="From"
            name="originCode"
            value={from}
            onChange={setFrom}
            icon={<PlaneTakeoff />}
            error={fe.originCode}
          />
          <CityCombobox
            label="To"
            name="destinationCode"
            value={to}
            onChange={setTo}
            icon={<PlaneLanding />}
            error={fe.destinationCode ?? sameCity}
          />
        </div>
        <div className="grid gap-5 sm:grid-cols-2">
          <Field id="cg-date" label="Travel date" error={fe.travelDate}>
            <Input
              {...fieldAria('cg-date', { error: fe.travelDate })}
              type="date"
              name="travelDate"
              min={minDate}
              max={maxDate}
              required
              defaultValue={v.travelDate ?? defaults.date ?? ''}
            />
          </Field>
          <Field
            id="cg-return"
            label="Return date"
            optional
            error={fe.returnDate}
            hint="Leave empty for one way."
          >
            <Input
              {...fieldAria('cg-return', { hint: true, error: fe.returnDate })}
              type="date"
              name="returnDate"
              min={minDate}
              max={maxDate}
              defaultValue={v.returnDate ?? ''}
            />
          </Field>
        </div>
      </Step>

      <Step n={2} title="Your travellers">
        <Stepper
          label="Seats"
          hint="You and the people travelling with you"
          value={seats}
          onChange={setSeats}
          min={1}
          max={MAX_SEATS_PER_BOOKING}
          name="seats"
          unit="seat"
        />
        <div className="grid gap-5 sm:grid-cols-2">
          <Field
            id="cg-airline"
            label="Preferred airline"
            optional
            error={fe.preferredAirline}
            hint="A preference only. We will ask more than one airline."
          >
            <Input
              {...fieldAria('cg-airline', { hint: true, error: fe.preferredAirline })}
              name="preferredAirline"
              maxLength={60}
              defaultValue={v.preferredAirline ?? ''}
            />
          </Field>
          <Field
            id="cg-title"
            label="Group name"
            optional
            error={fe.title}
            hint="Shown to others. Empty means we name it after the route."
          >
            <Input
              {...fieldAria('cg-title', { hint: true, error: fe.title })}
              name="title"
              maxLength={80}
              placeholder="e.g. Chhath at home, Patna"
              defaultValue={v.title ?? ''}
            />
          </Field>
        </div>
      </Step>

      <Step n={3} title="Fares and contact">
        <div className="grid gap-5 sm:grid-cols-2">
          <RupeeField
            id="cg-max"
            name="maxAcceptableFare"
            label={<Rs>Most you would pay per seat</Rs>}
            hint="Kept private. Helps us judge whether a quote is worth it."
            error={fe.maxAcceptableFare}
            defaultValue={v.maxAcceptableFare}
          />
          <RupeeField
            id="cg-ref"
            name="referenceIndividualFare"
            label={<Rs>Fare you have seen booking alone</Rs>}
            hint="Per seat, from an airline or travel site today."
            optional
            error={fe.referenceIndividualFare}
            defaultValue={v.referenceIndividualFare}
          />
        </div>
        <Field
          id="cg-phone"
          label="Mobile number"
          error={fe.contactPhone}
          hint="Only our team sees it, to coordinate this group."
        >
          <PhoneInput
            {...fieldAria('cg-phone', { hint: true, error: fe.contactPhone })}
            name="contactPhone"
            required
            defaultValue={v.contactPhone ?? defaults.phone ?? ''}
          />
        </Field>
        <Checkbox
          id="cg-share"
          name="shareNameWithGroup"
          label="Show my first name and initial to other members"
          description="Off by default. Otherwise you appear as “Traveller”."
        />
      </Step>

      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <p className="text-sm text-gray-600">
          Creating a group is free and does not commit you to buy anything.
        </p>
        <Button
          type="submit"
          variant="accent"
          size="lg"
          loading={pending}
          disabled={Boolean(sameCity)}
        >
          Create group
        </Button>
      </div>
    </form>
  );
}
