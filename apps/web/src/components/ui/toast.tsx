'use client';

import { CircleAlert, CircleCheck, X } from 'lucide-react';
import {
  createContext,
  use,
  useCallback,
  useEffect,
  useRef,
  useState,
  type ReactNode,
} from 'react';

type ToastTone = 'success' | 'error' | 'info';
interface ToastItem {
  id: number;
  tone: ToastTone;
  title: string;
  description?: string;
}

const DURATION = 5000;
const ToastContext = createContext<((t: Omit<ToastItem, 'id'>) => void) | null>(null);
let nextId = 0;

function Toast({ item, onDismiss }: { item: ToastItem; onDismiss: (id: number) => void }) {
  const [paused, setPaused] = useState(false);
  const remaining = useRef(DURATION);
  useEffect(() => {
    if (item.tone === 'error' || paused) return;
    const started = Date.now();
    const timer = window.setTimeout(() => onDismiss(item.id), remaining.current);
    return () => {
      window.clearTimeout(timer);
      remaining.current -= Date.now() - started;
    };
  }, [item, paused, onDismiss]);
  return (
    <li
      onPointerEnter={() => setPaused(true)}
      onPointerLeave={() => setPaused(false)}
      onFocus={() => setPaused(true)}
      onBlur={(e) => {
        if (!e.currentTarget.contains(e.relatedTarget as Node | null)) setPaused(false);
      }}
      className="flex w-full items-start gap-3 rounded-lg bg-navy-950 p-4 text-white shadow-lg motion-safe:animate-rise-in"
    >
      {item.tone === 'error' ? (
        <CircleAlert aria-hidden className="mt-0.5 size-5 shrink-0 text-danger-300" />
      ) : (
        <CircleCheck aria-hidden className="mt-0.5 size-5 shrink-0 text-success-400" />
      )}
      <div className="min-w-0 flex-1">
        <p className="text-sm font-semibold">{item.title}</p>
        {item.description ? (
          <p className="mt-0.5 text-sm text-navy-200">{item.description}</p>
        ) : null}
      </div>
      <button
        type="button"
        onClick={() => onDismiss(item.id)}
        aria-label="Dismiss"
        className="-m-1.5 grid size-8 place-items-center rounded-md text-navy-200 hover:bg-navy-800 hover:text-white"
      >
        <X aria-hidden className="size-4" />
      </button>
    </li>
  );
}

/**
 * Toasts (design spec §3.12): navy-950, max 3, success/info auto-dismiss after 5 s (paused on
 * hover or focus), errors persist until closed. Text is announced through live regions that exist
 * from the start (polite `status`, assertive `alert` for errors), because a live region inserted
 * together with its content is often not read. F8 moves focus to the list.
 */
export function ToastProvider({ children }: { children: ReactNode }) {
  const [items, setItems] = useState<ToastItem[]>([]);
  const [announce, setAnnounce] = useState({ polite: '', assertive: '' });
  const listRef = useRef<HTMLOListElement>(null);

  const push = useCallback((t: Omit<ToastItem, 'id'>) => {
    setItems((prev) => [...prev.slice(-2), { ...t, id: ++nextId }]);
    const text = [t.title, t.description].filter(Boolean).join('. ');
    setAnnounce((a) => (t.tone === 'error' ? { ...a, assertive: text } : { ...a, polite: text }));
  }, []);
  const dismiss = useCallback(
    (id: number) => setItems((prev) => prev.filter((x) => x.id !== id)),
    [],
  );

  // Clear the announcement once read, so the same message can be announced again.
  useEffect(() => {
    if (!announce.polite && !announce.assertive) return;
    const t = window.setTimeout(() => setAnnounce({ polite: '', assertive: '' }), 1000);
    return () => window.clearTimeout(t);
  }, [announce]);

  const hasItems = items.length > 0;
  useEffect(() => {
    if (!hasItems) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'F8') {
        e.preventDefault();
        listRef.current?.focus();
      }
    };
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, [hasItems]);

  return (
    <ToastContext value={push}>
      {children}
      <div role="status" className="sr-only">
        {announce.polite}
      </div>
      <div role="alert" className="sr-only">
        {announce.assertive}
      </div>
      <ol
        ref={listRef}
        tabIndex={-1}
        aria-label="Notifications"
        className="fixed inset-x-4 bottom-[calc(var(--ft-bottom-nav-h)+16px+env(safe-area-inset-bottom))] z-[60] mx-auto flex max-w-[420px] flex-col gap-2 outline-none empty:hidden md:inset-x-auto md:right-6 md:bottom-6 md:w-[420px]"
      >
        {items.map((t) => (
          <Toast key={t.id} item={t} onDismiss={dismiss} />
        ))}
      </ol>
    </ToastContext>
  );
}

export function useToast() {
  const ctx = use(ToastContext);
  return ctx ?? (() => undefined);
}
