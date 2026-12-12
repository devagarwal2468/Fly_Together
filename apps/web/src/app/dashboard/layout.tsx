import { DashboardNav } from '@/components/dashboard/dashboard-nav';
import { ToastProvider } from '@/components/ui/toast';

/**
 * Shared chrome only. Each dashboard page verifies the session itself (inside its own Suspense
 * boundary), and every Server Action re-verifies it again.
 */
export default function DashboardLayout({ children }: { children: React.ReactNode }) {
  return (
    <ToastProvider>
      <div className="bg-gray-50">
        <div className="container-page pt-6 sm:pt-8">
          <DashboardNav />
        </div>
        <div className="container-page pt-6 pb-12 sm:pt-8 sm:pb-16">{children}</div>
      </div>
    </ToastProvider>
  );
}
