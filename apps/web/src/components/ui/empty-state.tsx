import type { ReactNode } from 'react';
import { cn } from '@/lib/cn';

export function EmptyState({
  icon,
  title,
  children,
  action,
  className,
}: {
  icon?: ReactNode;
  title: ReactNode;
  children?: ReactNode;
  action?: ReactNode;
  className?: string;
}) {
  return (
    <div
      className={cn(
        'flex flex-col items-start gap-3 rounded-xl border border-dashed border-gray-300 bg-gray-50 p-6 sm:p-8',
        className,
      )}
    >
      {icon ? (
        <div className="grid size-11 place-items-center rounded-lg bg-white text-navy-400 shadow-xs ring-1 ring-gray-200 [&_svg]:size-5">
          {icon}
        </div>
      ) : null}
      <div className="max-w-prose space-y-1">
        <h2 className="text-h4">{title}</h2>
        {children ? <div className="text-sm text-gray-600">{children}</div> : null}
      </div>
      {action ? <div className="flex flex-wrap gap-3 pt-1">{action}</div> : null}
    </div>
  );
}
