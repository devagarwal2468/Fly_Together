'use client';

import { useActionState } from 'react';
import { Button } from '@/components/ui/button';
import { Select } from '@/components/ui/field';
import { updateBookingStatusAction } from '@/lib/actions/admin';
import { idle } from '@/lib/actions/state';
import { useActionToast } from './use-action-toast';
import { BOOKING_STATUS_LABELS } from './admin-format';

export function BookingStatusForm({ bookingId, status }: { bookingId: string; status: string }) {
  const [state, action, pending] = useActionState(
    updateBookingStatusAction.bind(null, bookingId),
    idle,
  );
  useActionToast(state);
  const id = `bs-${bookingId}`;
  return (
    <form action={action} className="flex items-center gap-2">
      <label htmlFor={id} className="sr-only">
        Booking status
      </label>
      <Select id={id} name="status" defaultValue={status} className="h-9 w-auto min-w-40 text-sm">
        {Object.entries(BOOKING_STATUS_LABELS).map(([value, label]) => (
          <option key={value} value={value}>
            {label}
          </option>
        ))}
      </Select>
      <Button type="submit" variant="secondary" size="sm" loading={pending}>
        Update
      </Button>
    </form>
  );
}
