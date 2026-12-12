'use client';

import * as RadixToast from '@radix-ui/react-toast';
import { CircleAlert, CircleCheck, X } from 'lucide-react';
import { createContext, use, useCallback, useState, type ReactNode } from 'react';

type ToastTone = 'success' | 'error' | 'info';
interface ToastItem {
  id: number;
  tone: ToastTone;
  title: string;
  description?: string;
}

const ToastContext = createContext<((t: Omit<ToastItem, 'id'>) => void) | null>(null);

/** Toasts (design spec §3.12): navy-950, polite for success, persistent assertive for errors. */
export function ToastProvider({ children }: { children: ReactNode }) {
  const [items, setItems] = useState<ToastItem[]>([]);
  const push = useCallback((t: Omit<ToastItem, 'id'>) => {
    setItems((prev) => [...prev.slice(-2), { ...t, id: Date.now() + Math.random() }]);
  }, []);
  return (
    <ToastContext value={push}>
      <RadixToast.Provider swipeDirection="down" duration={5000}>
        {children}
        {items.map((t) => (
          <RadixToast.Root
            key={t.id}
            type={t.tone === 'error' ? 'foreground' : 'background'}
            duration={t.tone === 'error' ? Infinity : 5000}
            onOpenChange={(open) => {
              if (!open) setItems((prev) => prev.filter((x) => x.id !== t.id));
            }}
            className="flex w-full items-start gap-3 rounded-lg bg-navy-950 p-4 text-white shadow-lg motion-safe:animate-rise-in"
          >
            {t.tone === 'error' ? (
              <CircleAlert aria-hidden className="mt-0.5 size-5 shrink-0 text-danger-300" />
            ) : (
              <CircleCheck aria-hidden className="mt-0.5 size-5 shrink-0 text-success-400" />
            )}
            <div className="min-w-0 flex-1">
              <RadixToast.Title className="text-sm font-semibold">{t.title}</RadixToast.Title>
              {t.description ? (
                <RadixToast.Description className="mt-0.5 text-sm text-navy-200">{t.description}</RadixToast.Description>
              ) : null}
            </div>
            <RadixToast.Close aria-label="Dismiss" className="-m-1.5 grid size-8 place-items-center rounded-md text-navy-200 hover:bg-navy-800 hover:text-white">
              <X aria-hidden className="size-4" />
            </RadixToast.Close>
          </RadixToast.Root>
        ))}
        <RadixToast.Viewport className="fixed inset-x-4 bottom-[calc(var(--ft-bottom-nav-h)+16px+env(safe-area-inset-bottom))] z-[60] mx-auto flex max-w-[420px] flex-col gap-2 outline-none md:inset-x-auto md:right-6 md:bottom-6 md:w-[420px]" />
      </RadixToast.Provider>
    </ToastContext>
  );
}

export function useToast() {
  const ctx = use(ToastContext);
  return ctx ?? (() => undefined);
}
