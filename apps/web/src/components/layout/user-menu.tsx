'use client';

import {
  useEffect,
  useId,
  useRef,
  useState,
  type KeyboardEvent,
  type ReactNode,
  type ToggleEvent,
} from 'react';
import { autoPlace } from '@/lib/anchored';

/**
 * Account menu behaviour: a disclosure button that opens a native popover (`popover="auto"`:
 * light dismiss, Escape and focus return come from the browser). Arrow keys, Home and End move
 * between the links and buttons inside; it closes when a link is followed or focus leaves it.
 * The content is server-rendered and passed as children (see AccountMenu).
 */
export function UserMenu({
  label,
  initials,
  children,
}: {
  label: string;
  initials: string;
  children: ReactNode;
}) {
  const id = useId();
  const panelId = `${id}-account`;
  const buttonRef = useRef<HTMLButtonElement>(null);
  const panelRef = useRef<HTMLDivElement>(null);
  const stop = useRef<(() => void) | null>(null);
  const [open, setOpen] = useState(false);
  useEffect(() => () => stop.current?.(), []);

  const items = () => [
    ...(panelRef.current?.querySelectorAll<HTMLElement>('a[href], button') ?? []),
  ];
  const focusItem = (index: number) => {
    const all = items();
    all.at(index % all.length)?.focus();
  };

  const onBeforeToggle = (e: ToggleEvent<HTMLDivElement>) => {
    const opening = e.newState === 'open';
    setOpen(opening);
    stop.current?.();
    stop.current =
      opening && buttonRef.current
        ? autoPlace(buttonRef.current, e.currentTarget, { side: 'bottom', align: 'end', offset: 8 })
        : null;
  };

  const onTriggerKey = (e: KeyboardEvent<HTMLButtonElement>) => {
    if (e.key !== 'ArrowDown' && e.key !== 'ArrowUp') return;
    e.preventDefault();
    if (!open) panelRef.current?.showPopover?.();
    focusItem(e.key === 'ArrowDown' ? 0 : -1);
  };

  const onPanelKey = (e: KeyboardEvent<HTMLDivElement>) => {
    const all = items();
    const i = all.indexOf(document.activeElement as HTMLElement);
    const next = { ArrowDown: i + 1, ArrowUp: i - 1, Home: 0, End: -1 }[e.key];
    if (next === undefined) return;
    e.preventDefault();
    focusItem(next);
  };

  const hide = () => {
    if (open) panelRef.current?.hidePopover?.();
  };

  return (
    <>
      <button
        ref={buttonRef}
        type="button"
        popoverTarget={panelId}
        aria-expanded={open}
        aria-controls={panelId}
        onKeyDown={onTriggerKey}
        className="grid size-11 place-items-center rounded-full hover:bg-gray-100"
        aria-label={label}
      >
        <span className="grid size-9 place-items-center rounded-full bg-navy-900 font-display text-sm font-bold text-white">
          {initials}
        </span>
      </button>
      <div
        ref={panelRef}
        id={panelId}
        popover="auto"
        onBeforeToggle={onBeforeToggle}
        onKeyDown={onPanelKey}
        onClick={(e) => {
          if ((e.target as Element).closest('a')) hide();
        }}
        onBlur={(e) => {
          const to = e.relatedTarget as Node | null;
          if (to && !e.currentTarget.contains(to) && to !== buttonRef.current) hide();
        }}
        className="w-64 rounded-lg border border-gray-200 bg-white p-1.5 text-navy-900 shadow-lg motion-safe:animate-rise-in"
      >
        {children}
      </div>
    </>
  );
}
