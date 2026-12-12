import type { ReactNode } from 'react';
import { cn } from '@/lib/cn';

/** Long-form text styling for content pages (max 65ch, calm rhythm, spaced headings). */
export function Prose({ children, className }: { children: ReactNode; className?: string }) {
  return (
    <div
      className={cn(
        'max-w-[42rem] text-base leading-relaxed text-gray-700',
        '[&_h2]:mt-12 [&_h2]:scroll-mt-24 [&_h2]:text-h3 [&_h2]:text-navy-950 [&>h2:first-child]:mt-0',
        '[&>section]:mt-12 [&>section:first-child]:mt-0 [&>section>h2]:mt-0',
        '[&_h3]:mt-8 [&_h3]:text-h4 [&_h3]:text-navy-950',
        '[&_p]:mt-4 [&_ul]:mt-4 [&_ul]:list-disc [&_ul]:space-y-2 [&_ul]:pl-5 [&_ol]:mt-4 [&_ol]:list-decimal [&_ol]:space-y-2 [&_ol]:pl-5',
        '[&_li]:pl-1 [&_li::marker]:text-gray-400 [&_strong]:font-semibold [&_strong]:text-navy-900',
        '[&_a]:font-semibold [&_a]:text-navy-600 [&_a]:underline [&_a]:underline-offset-2 hover:[&_a]:text-navy-800',
        className,
      )}
    >
      {children}
    </div>
  );
}

/** Highlighted note inside prose, e.g. "Draft for legal review". */
export function Callout({
  title,
  children,
  tone = 'warning',
}: {
  title: string;
  children: ReactNode;
  tone?: 'warning' | 'navy';
}) {
  return (
    <div
      role="note"
      className={cn(
        'mt-6 rounded-lg border p-4 text-sm leading-relaxed first:mt-0 [&_p]:!mt-0',
        tone === 'warning'
          ? 'border-warning-200 bg-warning-50 text-warning-800'
          : 'border-navy-100 bg-navy-50 text-navy-800',
      )}
    >
      <p className="font-semibold">{title}</p>
      <div className="mt-1">{children}</div>
    </div>
  );
}
