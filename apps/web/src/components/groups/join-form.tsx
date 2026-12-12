'use client';

import { MAX_SEATS_PER_BOOKING } from '@ft/domain';
import { useActionState, useRef, useState } from 'react';
import { joinGroupAction } from '@/lib/actions/groups';
import { idle, type ActionState } from '@/lib/actions/state';
import { newUuid } from '@/lib/uuid';
import { Alert } from '@/components/ui/alert';
import { Button } from '@/components/ui/button';
import { Checkbox, Field, fieldAria, PhoneInput } from '@/components/ui/field';
import { Stepper } from '@/components/ui/stepper';
import { useToast } from '@/components/ui/toast';

/**
 * Join a group. An Idempotency-Key (UUID) is generated per submit attempt and reused if the same
 * submission is retried, so a double tap never joins twice.
 */
export function JoinForm({ groupId, maxSeats }: { groupId: string; maxSeats: number }) {
  const toast = useToast();
  const keyRef = useRef<string | null>(null);
  const [seats, setSeats] = useState(1);
  const limit = Math.max(1, Math.min(MAX_SEATS_PER_BOOKING, maxSeats));
  const [state, action, pending] = useActionState(async (prev: ActionState, fd: FormData) => {
    keyRef.current ??= newUuid();
    fd.set('idempotencyKey', keyRef.current);
    const r = await joinGroupAction(groupId, prev, fd);
    if (r.status === 'success') {
      keyRef.current = null;
      toast({ tone: 'success', title: 'You’re in the group', description: r.message });
    } else if (!r.fieldErrors) keyRef.current = null;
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
      <Stepper
        label="Seats"
        hint={limit < MAX_SEATS_PER_BOOKING ? `${limit} left in this group` : 'Up to 9 per booking'}
        value={Math.min(seats, limit)}
        onChange={setSeats}
        min={1}
        max={limit}
        name="seats"
        unit="seat"
      />
      <Field
        id={`join-phone-${groupId}`}
        label="Mobile number"
        optional
        error={fe.contactPhone}
        hint="Only our team sees it, to reach you about this group."
      >
        <PhoneInput
          {...fieldAria(`join-phone-${groupId}`, { hint: true, error: fe.contactPhone })}
          name="contactPhone"
          defaultValue={state.values?.contactPhone ?? ''}
        />
      </Field>
      <Checkbox
        id={`join-share-${groupId}`}
        name="shareNameWithGroup"
        label="Show my first name and initial to other members"
        description="Off by default. Otherwise you appear as “Traveller”."
      />
      <Button type="submit" variant="accent" size="lg" block loading={pending}>
        Join this group
      </Button>
      <p className="text-center text-xs text-gray-600">
        No payment now. You can leave any time before you confirm a quote.
      </p>
    </form>
  );
}
