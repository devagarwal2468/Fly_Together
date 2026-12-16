'use client';

import { Pencil } from 'lucide-react';
import { useState, type ReactNode } from 'react';
import { cn } from '@/lib/cn';

/**
 * On a phone the full search form pushes the results a screen down, so it folds into one line
 * that opens the form when tapped. From the `sm` breakpoint up the form is always shown.
 */
export function CollapsibleSearch({
  title,
  detail,
  children,
}: {
  title: string;
  detail: string;
  children: ReactNode;
}) {
  const [open, setOpen] = useState(false);
  return (
    <>
      <button
        type="button"
        aria-expanded={open}
        aria-controls="search-form-panel"
        onClick={() => setOpen((o) => !o)}
        className={cn(
          'flex w-full items-center gap-3 rounded-2xl border border-gray-200 bg-white px-4 py-3 text-left shadow-xs sm:hidden',
          open && 'mb-3',
        )}
      >
        <span className="min-w-0 flex-1">
          <span className="block truncate font-semibold text-gray-900">{title}</span>
          <span className="block truncate text-sm text-gray-500">{detail}</span>
        </span>
        <span className="inline-flex shrink-0 items-center gap-1.5 rounded-full bg-blue-50 px-3 py-1.5 text-sm font-semibold text-blue-700">
          <Pencil aria-hidden className="size-3.5" />
          {open ? 'Close' : 'Edit'}
        </span>
      </button>
      <div id="search-form-panel" className={cn(open ? 'block' : 'hidden', 'sm:block')}>
        {children}
      </div>
    </>
  );
}
