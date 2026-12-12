import type { ReactNode } from 'react';
import { CircleAlert, CircleCheck, Info, TriangleAlert } from 'lucide-react';
import { cn } from '@/lib/cn';

type Tone = 'info' | 'success' | 'warning' | 'danger' | 'navy';

const tones: Record<Tone, { box: string; icon: ReactNode }> = {
  info: { box: 'bg-info-50 border-info-200 text-info-800', icon: <Info aria-hidden /> },
  navy: { box: 'bg-navy-50 border-navy-100 text-navy-800', icon: <Info aria-hidden /> },
  success: {
    box: 'bg-success-50 border-success-200 text-success-800',
    icon: <CircleCheck aria-hidden />,
  },
  warning: {
    box: 'bg-warning-50 border-warning-200 text-warning-800',
    icon: <TriangleAlert aria-hidden />,
  },
  danger: {
    box: 'bg-danger-50 border-danger-200 text-danger-800',
    icon: <CircleAlert aria-hidden />,
  },
};

export function Alert({
  tone = 'info',
  title,
  children,
  className,
  role,
  action,
}: {
  tone?: Tone;
  title?: ReactNode;
  children?: ReactNode;
  className?: string;
  role?: 'alert' | 'status';
  action?: ReactNode;
}) {
  const t = tones[tone];
  return (
    <div
      role={role}
      className={cn(
        'flex gap-3 rounded-lg border p-4 text-sm [&>svg]:mt-0.5 [&>svg]:size-5 [&>svg]:shrink-0',
        t.box,
        className,
      )}
    >
      {t.icon}
      <div className="min-w-0 flex-1 space-y-1">
        {title ? <p className="font-semibold">{title}</p> : null}
        {children ? (
          <div className="leading-relaxed [&_a]:font-semibold [&_a]:underline [&_a]:underline-offset-2">
            {children}
          </div>
        ) : null}
        {action ? <div className="pt-2">{action}</div> : null}
      </div>
    </div>
  );
}
