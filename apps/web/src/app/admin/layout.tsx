import { Shield } from 'lucide-react';
import { Suspense, type ReactNode } from 'react';
import { AdminNav } from '@/components/admin/admin-nav';
import { AdminSkeleton } from '@/components/admin/page-header';
import { ServiceUnavailable } from '@/components/ui/service-unavailable';
import { ToastProvider } from '@/components/ui/toast';
import { requireAdmin } from '@/lib/server/session';

/**
 * The role check runs here on the server (and again in every page and Server Action), never only
 * in proxy.ts. Nothing of the console renders until the session is verified as ADMIN.
 */
async function AdminGate({ children }: { children: ReactNode }) {
  const user = await requireAdmin('/admin');
  if (!user) {
    return (
      <div className="container-page py-10">
        <ServiceUnavailable title="The admin console is unavailable right now" retryHref="/admin">
          <p>We could not verify your session because the identity service did not respond.</p>
        </ServiceUnavailable>
      </div>
    );
  }
  return (
    <div
      data-replaces-bottom-nav
      className="container-page py-6 lg:grid lg:grid-cols-[240px_minmax(0,1fr)] lg:gap-8 lg:py-10"
    >
      <aside className="mb-6 lg:mb-0">
        <div className="lg:sticky lg:top-24 lg:rounded-xl lg:bg-gray-50 lg:p-3">
          <p className="mb-2 hidden items-center gap-2 px-3 pt-1 text-xs font-semibold tracking-[0.08em] text-gray-600 uppercase lg:flex">
            <Shield aria-hidden className="size-3.5" /> Admin console
          </p>
          <AdminNav />
          <p className="mt-4 hidden px-3 text-xs leading-relaxed text-gray-600 lg:block">
            Signed in as {user.name}. Every change here is checked again by the services.
          </p>
        </div>
      </aside>
      <div className="min-w-0">{children}</div>
    </div>
  );
}

export default function AdminLayout({ children }: { children: ReactNode }) {
  return (
    <ToastProvider>
      <Suspense
        fallback={
          <div className="container-page py-10">
            <AdminSkeleton />
          </div>
        }
      >
        <AdminGate>{children}</AdminGate>
      </Suspense>
    </ToastProvider>
  );
}
