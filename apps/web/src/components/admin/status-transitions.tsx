'use client';

import { allowedTransitions, STATUS_LABELS, type GroupStatus } from '@ft/domain';
import { useActionState, useState } from 'react';
import { Button } from '@/components/ui/button';
import { Dialog, DialogClose } from '@/components/ui/dialog';
import { Field, Textarea, fieldAria } from '@/components/ui/field';
import { changeStatusAction } from '@/lib/actions/admin';
import { idle } from '@/lib/actions/state';
import { useActionToast } from './use-action-toast';

/** Only the transitions the workflow allows from the current status (allowedTransitions). */
export function StatusTransitions({
  groupId,
  status,
  route,
  seatsTaken,
  minGroupSize,
  hasActiveQuote,
}: {
  groupId: string;
  status: GroupStatus;
  route: string;
  seatsTaken: number;
  minGroupSize: number;
  hasActiveQuote: boolean;
}) {
  const [state, action, pending] = useActionState(changeStatusAction.bind(null, groupId), idle);
  const [confirmOpen, setConfirmOpen] = useState(false);
  const [note, setNote] = useState('');
  useActionToast(state);
  const next = allowedTransitions(status);
  const forward = next.filter((s) => s !== 'CANCELLED');
  const canCancel = next.includes('CANCELLED');
  // Mirrors the service's business rules so the button explains itself instead of failing.
  const blockedReason = (s: GroupStatus): string | null => {
    if (s === 'MIN_REACHED' && seatsTaken < minGroupSize)
      return `Needs ${minGroupSize - seatsTaken} more ${minGroupSize - seatsTaken === 1 ? 'seat' : 'seats'}, or lower the minimum group size below.`;
    if ((s === 'QUOTE_RECEIVED' || s === 'PASSENGER_CONFIRMATION') && !hasActiveQuote)
      return 'Add an airline quote first.';
    return null;
  };
  const reasons = forward.map((s) => [s, blockedReason(s)] as const).filter(([, r]) => r);

  if (next.length === 0) {
    return (
      <p className="text-sm text-gray-600">
        This group is in a final state. No further status changes are possible.
      </p>
    );
  }
  return (
    <div className="space-y-4">
      <form action={action} className="space-y-4">
        <Field
          id="status-note"
          label="Note to members"
          optional
          hint="Included in the status-change notification. Max 500 characters."
        >
          <Textarea
            {...fieldAria('status-note', { hint: true })}
            name="note"
            maxLength={500}
            rows={2}
            value={note}
            onChange={(e) => setNote(e.target.value)}
            className="min-h-16"
          />
        </Field>
        <div className="flex flex-wrap gap-2">
          {forward.map((s) => (
            <Button
              key={s}
              type="submit"
              name="status"
              value={s}
              variant="primary"
              size="sm"
              loading={pending}
              disabled={blockedReason(s) !== null}
              aria-describedby={blockedReason(s) ? `blocked-${s}` : undefined}
              className="min-h-11 sm:min-h-9"
            >
              Move to {STATUS_LABELS[s]}
            </Button>
          ))}
          {canCancel ? (
            <Button
              type="button"
              variant="secondary"
              size="sm"
              className="min-h-11 text-danger-700 sm:min-h-9"
              onClick={() => setConfirmOpen(true)}
              disabled={pending}
            >
              Cancel group…
            </Button>
          ) : null}
        </div>
        {reasons.length ? (
          <ul className="space-y-1 text-sm text-gray-600">
            {reasons.map(([s, r]) => (
              <li key={s} id={`blocked-${s}`}>
                <span className="font-medium text-navy-900">{STATUS_LABELS[s]}:</span> {r}
              </li>
            ))}
          </ul>
        ) : null}
      </form>
      {canCancel ? (
        <Dialog
          open={confirmOpen}
          onOpenChange={setConfirmOpen}
          title={`Cancel the ${route} group?`}
          description="Members are notified and nobody can join or confirm afterwards. This cannot be undone."
        >
          <form
            action={action}
            onSubmit={() => setConfirmOpen(false)}
            className="flex flex-col-reverse gap-2 sm:flex-row sm:justify-end"
          >
            <input type="hidden" name="note" value={note} />
            <DialogClose>
              <Button variant="secondary">Keep group</Button>
            </DialogClose>
            <Button type="submit" name="status" value="CANCELLED" variant="danger">
              Yes, cancel group
            </Button>
          </form>
        </Dialog>
      ) : null}
      {state.status === 'error' ? (
        <p role="alert" className="text-sm font-medium text-danger-700">
          {state.message}
        </p>
      ) : null}
    </div>
  );
}
