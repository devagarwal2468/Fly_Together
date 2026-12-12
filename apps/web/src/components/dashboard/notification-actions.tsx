'use client';

import { CheckCheck } from 'lucide-react';
import { useActionState } from 'react';
import { markAllNotificationsReadAction, markNotificationReadAction } from '@/lib/actions/account';
import { idle, type ActionState } from '@/lib/actions/state';
import { Button } from '@/components/ui/button';
import { useToast } from '@/components/ui/toast';

export function MarkAllReadButton({ disabled }: { disabled: boolean }) {
  const toast = useToast();
  const [state, action, pending] = useActionState(async (prev: ActionState) => {
    const r = await markAllNotificationsReadAction(prev);
    if (r.status === 'success') toast({ tone: 'success', title: 'All caught up' });
    else toast({ tone: 'error', title: r.message ?? 'Could not mark notifications as read' });
    return r;
  }, idle);
  return (
    <form action={action}>
      <Button
        type="submit"
        variant="ghost"
        size="sm"
        loading={pending}
        disabled={disabled}
        icon={<CheckCheck aria-hidden className="size-4" />}
        aria-describedby={state.status === 'error' ? 'mark-all-error' : undefined}
      >
        Mark all as read
      </Button>
    </form>
  );
}

export function MarkReadButton({ id, title }: { id: string; title: string }) {
  const [, action, pending] = useActionState(async () => {
    await markNotificationReadAction(id);
    return idle;
  }, idle);
  return (
    <form action={action} className="relative z-10">
      <Button
        type="submit"
        variant="ghost"
        size="sm"
        loading={pending}
        aria-label={`Mark "${title}" as read`}
        className="min-h-11 sm:min-h-9"
      >
        Mark read
      </Button>
    </form>
  );
}
