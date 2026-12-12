import { Ban, CircleCheck, Plane, XCircle } from 'lucide-react';
import { Badge, type BadgeTone } from '@/components/ui/badge';

const MAP: Record<string, { label: string; tone: BadgeTone; icon: React.ReactNode }> = {
  CONFIRMED: { label: 'Seats confirmed', tone: 'success', icon: <CircleCheck aria-hidden /> },
  BOOKED: { label: 'Booked (simulated)', tone: 'success-solid', icon: <Plane aria-hidden /> },
  DECLINED: { label: 'Quote declined', tone: 'neutral', icon: <XCircle aria-hidden /> },
  CANCELLED: { label: 'Cancelled', tone: 'neutral', icon: <Ban aria-hidden /> },
};

export function BookingStatusBadge({ status }: { status: string }) {
  const m = MAP[status] ?? { label: status, tone: 'neutral' as const, icon: null };
  return (
    <Badge tone={m.tone} icon={m.icon}>
      {m.label}
    </Badge>
  );
}
