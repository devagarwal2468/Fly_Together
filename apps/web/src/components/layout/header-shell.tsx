'use client';

import { useEffect, useState, type ReactNode } from 'react';
import { cn } from '@/lib/cn';

/** Solid white sticky header; the bottom border appears only after 8px of scroll (spec §3.1). */
export function HeaderShell({ children }: { children: ReactNode }) {
  const [scrolled, setScrolled] = useState(false);
  useEffect(() => {
    const on = () => setScrolled(window.scrollY > 8);
    on();
    window.addEventListener('scroll', on, { passive: true });
    return () => window.removeEventListener('scroll', on);
  }, []);
  return (
    <header
      className={cn(
        'sticky top-0 z-30 bg-white transition-[border-color] duration-[var(--ft-dur-fast)]',
        'border-b',
        scrolled ? 'border-gray-200' : 'border-transparent',
      )}
    >
      {children}
    </header>
  );
}
