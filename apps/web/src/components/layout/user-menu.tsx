'use client';

import * as Menu from '@radix-ui/react-dropdown-menu';
import { Bell, LayoutDashboard, LogOut, Shield, Ticket, UserRound } from 'lucide-react';
import Link from 'next/link';
import { logoutAction } from '@/lib/actions/auth';

function initials(name: string) {
  const parts = name.trim().split(/\s+/);
  return ((parts[0]?.[0] ?? '') + (parts.length > 1 ? (parts.at(-1)?.[0] ?? '') : '')).toUpperCase();
}

const item =
  'flex min-h-11 cursor-pointer items-center gap-3 rounded-md px-3 text-sm font-medium text-navy-900 outline-none data-[highlighted]:bg-gray-100 [&_svg]:size-4 [&_svg]:text-gray-600';

export function UserMenu({ name, email, isAdmin }: { name: string; email: string; isAdmin: boolean }) {
  return (
    <Menu.Root>
      <Menu.Trigger
        className="grid size-11 place-items-center rounded-full hover:bg-gray-100"
        aria-label={`Account menu for ${name}`}
      >
        <span className="grid size-9 place-items-center rounded-full bg-navy-900 font-display text-sm font-bold text-white">
          {initials(name) || '?'}
        </span>
      </Menu.Trigger>
      <Menu.Portal>
        <Menu.Content
          align="end"
          sideOffset={8}
          className="z-40 w-64 rounded-lg border border-gray-200 bg-white p-1.5 shadow-lg motion-safe:animate-rise-in"
        >
          <div className="px-3 py-2.5">
            <p className="truncate text-sm font-semibold text-navy-950">{name}</p>
            <p className="truncate text-sm text-gray-600">{email}</p>
          </div>
          <Menu.Separator className="my-1 h-px bg-gray-200" />
          <Menu.Item asChild>
            <Link href="/dashboard" className={item}>
              <LayoutDashboard aria-hidden /> My groups
            </Link>
          </Menu.Item>
          <Menu.Item asChild>
            <Link href="/dashboard/bookings" className={item}>
              <Ticket aria-hidden /> Bookings
            </Link>
          </Menu.Item>
          <Menu.Item asChild>
            <Link href="/dashboard/notifications" className={item}>
              <Bell aria-hidden /> Notifications
            </Link>
          </Menu.Item>
          <Menu.Item asChild>
            <Link href="/dashboard/profile" className={item}>
              <UserRound aria-hidden /> Profile &amp; privacy
            </Link>
          </Menu.Item>
          {isAdmin ? (
            <Menu.Item asChild>
              <Link href="/admin" className={item}>
                <Shield aria-hidden /> Admin console
              </Link>
            </Menu.Item>
          ) : null}
          <Menu.Separator className="my-1 h-px bg-gray-200" />
          <form action={logoutAction}>
            <Menu.Item asChild onSelect={(e) => e.preventDefault()}>
              <button type="submit" className={`${item} w-full`}>
                <LogOut aria-hidden /> Sign out
              </button>
            </Menu.Item>
          </form>
        </Menu.Content>
      </Menu.Portal>
    </Menu.Root>
  );
}
