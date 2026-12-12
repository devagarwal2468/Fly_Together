'use client';

import { Bell, LayoutDashboard, LogOut, Shield, Ticket, UserRound } from 'lucide-react';
import Link from 'next/link';
import { useEffect, useId, useRef, useState, type KeyboardEvent, type ToggleEvent } from 'react';
import { logoutAction } from '@/lib/actions/auth';
import { autoPlace } from '@/lib/anchored';

function initials(name: string) {
  const parts = name.trim().split(/\s+/);
  return ((parts[0]?.[0] ?? '') + (parts.length > 1 ? (parts.at(-1)?.[0] ?? '') : '')).toUpperCase();
}

const item =
  'flex min-h-11 w-full cursor-pointer items-center gap-3 rounded-md px-3 text-sm font-medium text-navy-900 hover:bg-gray-100 focus-visible:bg-gray-100 [&_svg]:size-4 [&_svg]:text-gray-600';

/**
 * Account menu: a disclosure button that opens a native popover of links (`popover="auto"`:
 * light dismiss, Escape and focus return come from the browser). Arrow keys, Home and End move
 * between items; it closes when a link is followed or focus leaves it.
 */
export function UserMenu({ name, email, isAdmin }: { name: string; email: string; isAdmin: boolean }) {
  const id = useId();
  const panelId = `${id}-account`;
  const buttonRef = useRef<HTMLButtonElement>(null);
  const panelRef = useRef<HTMLDivElement>(null);
  const stop = useRef<(() => void) | null>(null);
  const [open, setOpen] = useState(false);
  useEffect(() => () => stop.current?.(), []);

  const items = () => [...(panelRef.current?.querySelectorAll<HTMLElement>('a[href], button') ?? [])];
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
    if (!open) panelRef.current?.showPopover();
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
    if (open) panelRef.current?.hidePopover();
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
        aria-label={`Account menu for ${name}`}
      >
        <span className="grid size-9 place-items-center rounded-full bg-navy-900 font-display text-sm font-bold text-white">
          {initials(name) || '?'}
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
        <div className="px-3 py-2.5">
          <p className="truncate text-sm font-semibold text-navy-950">{name}</p>
          <p className="truncate text-sm text-gray-600">{email}</p>
        </div>
        <hr className="my-1 border-gray-200" />
        <ul>
          <li>
            <Link href="/dashboard" className={item}>
              <LayoutDashboard aria-hidden /> My groups
            </Link>
          </li>
          <li>
            <Link href="/dashboard/bookings" className={item}>
              <Ticket aria-hidden /> Bookings
            </Link>
          </li>
          <li>
            <Link href="/dashboard/notifications" className={item}>
              <Bell aria-hidden /> Notifications
            </Link>
          </li>
          <li>
            <Link href="/dashboard/profile" className={item}>
              <UserRound aria-hidden /> Profile &amp; privacy
            </Link>
          </li>
          {isAdmin ? (
            <li>
              <Link href="/admin" className={item}>
                <Shield aria-hidden /> Admin console
              </Link>
            </li>
          ) : null}
        </ul>
        <hr className="my-1 border-gray-200" />
        <form action={logoutAction}>
          <button type="submit" className={item}>
            <LogOut aria-hidden /> Sign out
          </button>
        </form>
      </div>
    </>
  );
}
