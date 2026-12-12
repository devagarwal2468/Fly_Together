import type { Metadata, Viewport } from 'next';
import { Suspense } from 'react';
import { BottomNavWithCount } from '@/components/layout/bottom-nav-server';
import { DemoBanner } from '@/components/layout/demo-banner';
import { SiteFooter } from '@/components/layout/site-footer';
import { SiteHeader } from '@/components/layout/site-header';
import { SkipLink } from '@/components/layout/skip-link';
import { PopoverPolyfill } from '@/components/popover-polyfill';
import { fontDisplay, fontText } from './fonts';
import './globals.css';

export const metadata: Metadata = {
  title: {
    default: 'FlyTogether India · Group fares for festival travel',
    template: '%s · FlyTogether India',
  },
  description:
    'Go home for the festivals, not broke. Join travellers on your route and date, and see real airline group quotes before you commit. MVP demo.',
  applicationName: 'FlyTogether India',
};

export const viewport: Viewport = {
  themeColor: '#FFFFFF',
  width: 'device-width',
  initialScale: 1,
  viewportFit: 'cover',
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en-IN" className={`${fontText.variable} ${fontDisplay.variable}`}>
      <body className="flex min-h-dvh flex-col bg-white text-navy-900">
        <SkipLink />
        <PopoverPolyfill />
        <DemoBanner />
        <SiteHeader />
        <main id="main" tabIndex={-1} className="flex-1 focus:outline-none">
          {children}
        </main>
        <SiteFooter />
        <Suspense fallback={null}>
          <BottomNavWithCount />
        </Suspense>
      </body>
    </html>
  );
}
