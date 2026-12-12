'use client';

import * as RadixDialog from '@radix-ui/react-dialog';
import { X } from 'lucide-react';
import type { ReactNode } from 'react';
import { cn } from '@/lib/cn';

/**
 * Accessible modal (Radix: focus trap, Esc, focus return, aria-labelledby/-describedby).
 * Centred on desktop, a bottom sheet on small screens with a visible close button (WCAG 2.5.7).
 */
export function Dialog({
  open,
  onOpenChange,
  trigger,
  title,
  description,
  children,
  className,
}: {
  open?: boolean;
  onOpenChange?: (open: boolean) => void;
  trigger?: ReactNode;
  title: ReactNode;
  description?: ReactNode;
  children: ReactNode;
  className?: string;
}) {
  return (
    <RadixDialog.Root open={open} onOpenChange={onOpenChange}>
      {trigger ? <RadixDialog.Trigger asChild>{trigger}</RadixDialog.Trigger> : null}
      <RadixDialog.Portal>
        <RadixDialog.Overlay className="fixed inset-0 z-50 bg-[rgb(6_20_49/0.48)] motion-safe:animate-fade-in" />
        <RadixDialog.Content
          className={cn(
            'fixed z-50 bg-white shadow-xl focus:outline-none',
            'inset-x-0 bottom-0 max-h-[90dvh] overflow-y-auto rounded-t-3xl p-6 pb-[max(24px,env(safe-area-inset-bottom))] motion-safe:animate-sheet-up',
            'sm:inset-auto sm:top-1/2 sm:left-1/2 sm:w-[calc(100%-2rem)] sm:max-w-lg sm:-translate-x-1/2 sm:-translate-y-1/2 sm:rounded-2xl sm:pb-6 sm:motion-safe:animate-fade-in',
            className,
          )}
        >
          <div aria-hidden className="mx-auto -mt-2 mb-4 h-1 w-9 rounded-full bg-gray-300 sm:hidden" />
          <div className="flex items-start justify-between gap-4">
            <RadixDialog.Title className="font-display text-h3 text-navy-950">{title}</RadixDialog.Title>
            <RadixDialog.Close
              className="-mt-1 -mr-2 grid size-11 shrink-0 place-items-center rounded-lg text-gray-600 hover:bg-gray-100"
              aria-label="Close"
            >
              <X aria-hidden className="size-5" />
            </RadixDialog.Close>
          </div>
          {description ? (
            <RadixDialog.Description className="mt-2 text-base text-gray-700">{description}</RadixDialog.Description>
          ) : (
            <RadixDialog.Description className="sr-only">Dialog</RadixDialog.Description>
          )}
          <div className="mt-5">{children}</div>
        </RadixDialog.Content>
      </RadixDialog.Portal>
    </RadixDialog.Root>
  );
}

export const DialogClose = RadixDialog.Close;
