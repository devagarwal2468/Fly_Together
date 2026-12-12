import { Ban, CircleCheck, CircleDot, Clock, Plane, Send, UserCheck } from 'lucide-react';
import type { GroupStatus } from '@ft/domain';
import { asGroupStatus, STATUS_SHORT, statusTone } from '@/lib/status';
import { Badge } from './badge';

const ICONS: Record<GroupStatus, typeof CircleDot> = {
  GATHERING: CircleDot,
  MIN_REACHED: UserCheck,
  REQUESTING_QUOTES: Send,
  QUOTE_RECEIVED: CircleCheck,
  PASSENGER_CONFIRMATION: Clock,
  BOOKING_CONFIRMED: Plane,
  CANCELLED: Ban,
};

/** Status is never colour-only: every pill has an icon and a text label. */
export function StatusPill({
  status,
  actionNeeded = false,
}: {
  status: string;
  actionNeeded?: boolean;
}) {
  const s = asGroupStatus(status);
  const Icon = ICONS[s];
  return (
    <Badge tone={statusTone(s)} icon={<Icon aria-hidden />}>
      {actionNeeded && s === 'PASSENGER_CONFIRMATION' ? 'Action needed' : STATUS_SHORT[s]}
    </Badge>
  );
}
