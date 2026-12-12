'use client';

import { useActionState, useState } from 'react';
import { cancelBookingAction } from '@/lib/actions/groups';
import { idle, type ActionState } from '@/lib/actions/state';
import { Alert } from '@/components/ui/alert';
import { Button } from '@/components/ui/button';
import { Dialog, DialogClose } from '@/components/ui/dialog';
import { useToast } from '@/components/ui/toast';

export function CancelBookingButton({ bookingId, label }: { bookingId: string; label: string }) {
  const [open, setOpen] = useState(false);
  const toast = useToast();
  const [state, action, pending] = useActionState(async (prev: ActionState) => {
    const r = await cancelBookingAction(bookingId, prev);
    if (r.status === 'success') {
      setOpen(false);
      toast({ tone: 'success', title: 'Booking request cancelled' });
    }
    return r;
  }, idle);
  return (
    <Dialog
      open={open}
      onOpenChange={setOpen}
      trigger={
        <Button variant="secondary" size="sm">
          Cancel booking
        </Button>
      }
      title={`Cancel your booking on ${label}?`}
      description="Your confirmed seats will be released. If the airline booking has already been made, the airline's group rules apply instead."
    >
      <form action={action} className="space-y-4">
        {state.status === 'error' && state.message ? (
          <Alert
            tone={state.reason === 'REFUND_POLICY_OFFLINE' ? 'warning' : 'danger'}
            role="alert"
          >
            {state.message}
          </Alert>
        ) : null}
        <div className="flex flex-col-reverse gap-3 sm:flex-row sm:justify-end">
          <DialogClose>
            <Button variant="secondary">Keep booking</Button>
          </DialogClose>
          <Button type="submit" variant="danger" loading={pending}>
            Yes, cancel booking
          </Button>
        </div>
      </form>
    </Dialog>
  );
}
