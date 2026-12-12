import type { ReactNode } from 'react';
import { cn } from '@/lib/cn';

export type BadgeTone =
  | 'navy'
  | 'success'
  | 'success-solid'
  | 'info'
  | 'warning'
  | 'danger'
  | 'neutral'
  | 'orange';

const tones: Record<BadgeTone, string> = {
  navy: 'bg-navy-50 text-navy-700 border-navy-200',
  success: 'bg-success-50 text-success-700 border-success-200',
  'success-solid': 'bg-success-700 text-white border-success-700',
  info: 'bg-info-50 text-info-700 border-info-200',
  warning: 'bg-warning-50 text-warning-800 border-warning-200',
  danger: 'bg-danger-50 text-danger-700 border-danger-200',
  neutral: 'bg-gray-100 text-gray-700 border-gray-200',
  orange: 'bg-orange-50 text-orange-700 border-orange-200',
};

export function Badge({
  tone = 'neutral',
  icon,
  children,
  className,
}: {
  tone?: BadgeTone;
  icon?: ReactNode;
  children: ReactNode;
  className?: string;
}) {
  return (
    <span
      className={cn(
        'inline-flex items-center gap-1 rounded-sm border px-1.5 py-0.5 text-xs font-semibold whitespace-nowrap',
        '[&_svg]:size-3.5 [&_svg]:shrink-0',
        tones[tone],
        className,
      )}
    >
      {icon}
      {children}
    </span>
  );
}
