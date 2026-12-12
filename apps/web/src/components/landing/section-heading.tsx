import type { ReactNode } from 'react';
import { cn } from '@/lib/cn';

export function SectionHeading({
  eyebrow,
  title,
  id,
  children,
  action,
  className,
}: {
  eyebrow?: string;
  title: ReactNode;
  id: string;
  children?: ReactNode;
  action?: ReactNode;
  className?: string;
}) {
  return (
    <div
      className={cn('flex flex-col gap-4 md:flex-row md:items-end md:justify-between', className)}
    >
      <div className="max-w-2xl">
        {eyebrow ? (
          <p className="text-xs font-semibold tracking-[0.08em] text-orange-700 uppercase">
            {eyebrow}
          </p>
        ) : null}
        <h2 id={id} className="mt-2 text-h2 md:text-[2.125rem] md:leading-[2.625rem]">
          {title}
        </h2>
        {children ? (
          <div className="mt-3 text-base text-gray-600 md:text-lg">{children}</div>
        ) : null}
      </div>
      {action ? <div className="shrink-0">{action}</div> : null}
    </div>
  );
}
