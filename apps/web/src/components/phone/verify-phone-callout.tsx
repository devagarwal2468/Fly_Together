import { ShieldCheck } from 'lucide-react';
import { ButtonLink } from '@/components/ui/button';
import { verifyPhoneHref } from '@/lib/phone-verification';
import { cn } from '@/lib/cn';

const COPY = {
  join: {
    title: 'Verify your mobile number to join',
    body: 'Seats are kept for real travellers, so each member verifies one Indian mobile number. It takes a minute, and you come straight back here.',
  },
  create: {
    title: 'Verify your mobile number to start a group',
    body: 'Seats are kept for real travellers, so each member verifies one Indian mobile number. It takes a minute, and you come straight back to this form.',
  },
  dashboard: {
    title: 'Verify your mobile number',
    body: 'You need a verified mobile number to start or join a group.',
  },
} as const;

/** F6: where a create/join needs a verified number, this replaces the action with a way there. */
export function VerifyPhoneCallout({
  next,
  purpose,
  className,
}: {
  /** Same-site path to come back to after verifying. */
  next: string;
  purpose: keyof typeof COPY;
  className?: string;
}) {
  const copy = COPY[purpose];
  return (
    <div
      className={cn(
        'flex flex-col gap-4 rounded-xl border border-navy-100 bg-navy-50 p-5 text-navy-800',
        purpose === 'dashboard' && 'sm:flex-row sm:items-center sm:justify-between',
        className,
      )}
    >
      <div className="flex gap-3">
        <ShieldCheck aria-hidden className="mt-0.5 size-5 shrink-0" />
        <div>
          <p className="font-semibold">{copy.title}</p>
          <p className="text-sm">{copy.body}</p>
        </div>
      </div>
      <ButtonLink
        href={verifyPhoneHref(next)}
        variant={purpose === 'dashboard' ? 'primary' : 'accent'}
        size={purpose === 'dashboard' ? 'md' : 'lg'}
        block={purpose !== 'dashboard'}
        className="shrink-0"
      >
        Verify mobile number
      </ButtonLink>
    </div>
  );
}
