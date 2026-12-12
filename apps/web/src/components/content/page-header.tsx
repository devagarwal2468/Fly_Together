import type { ReactNode } from 'react';
import { cn } from '@/lib/cn';

/** Left-aligned page header: overline, H1, optional lead and last-updated line. */
export function PageHeader({
  eyebrow,
  title,
  lead,
  updated,
  children,
  className,
}: {
  eyebrow?: string;
  title: ReactNode;
  lead?: ReactNode;
  updated?: string;
  children?: ReactNode;
  className?: string;
}) {
  return (
    <header className={cn('border-b border-gray-200 bg-gray-50', className)}>
      <div className="container-page py-10 md:py-14">
        <div className="max-w-[42rem]">
          {eyebrow ? (
            <p className="text-xs font-semibold tracking-[0.08em] text-orange-700 uppercase">
              {eyebrow}
            </p>
          ) : null}
          <h1 className="mt-3 text-h1 text-navy-950 md:text-[2.75rem] md:leading-[3.125rem]">
            {title}
          </h1>
          {lead ? <div className="mt-4 text-lg text-gray-600">{lead}</div> : null}
          {updated ? <p className="mt-5 text-sm text-gray-600">Last updated {updated}</p> : null}
          {children}
        </div>
      </div>
    </header>
  );
}
