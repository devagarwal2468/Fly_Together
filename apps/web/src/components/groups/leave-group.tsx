'use client';

import { useActionState, useState } from 'react';
import { leaveGroupAction } from '@/lib/actions/groups';
import { idle, type ActionState } from '@/lib/actions/state';
import { Alert } from '@/components/ui/alert';
import { Button } from '@/components/ui/button';
import { Dialog, DialogClose } from '@/components/ui/dialog';
import { useToast } from '@/components/ui/toast';

export function LeaveGroupButton({ groupId, routeLabel }: { groupId: string; routeLabel: string }) {
  const [open, setOpen] = useState(false);
  const toast = useToast();
  const [state, action, pending] = useActionState(async (prev: ActionState) => {
    const r = await leaveGroupAction(groupId, prev);
    if (r.status === 'success') {
      setOpen(false);
      toast({ tone: 'success', title: 'Seats released', description: r.message });
    }
    return r;
  }, idle);
  return (
    <Dialog
      open={open}
      onOpenChange={setOpen}
      trigger={
        <Button variant="ghost" block>
          Leave group
        </Button>
      }
      title={`Release your seats on ${routeLabel}?`}
      description="Other travellers will see one fewer member. You can join again later if the group is still open."
    >
      <form action={action} className="space-y-4">
        {state.status === 'error' && state.message ? (
          <Alert tone="danger" role="alert">
            {state.message}
          </Alert>
        ) : null}
        <div className="flex flex-col-reverse gap-3 sm:flex-row sm:justify-end">
          <DialogClose asChild>
            <Button variant="secondary">Keep my seats</Button>
          </DialogClose>
          <Button type="submit" variant="danger" loading={pending}>
            Yes, leave group
          </Button>
        </div>
      </form>
    </Dialog>
  );
}
