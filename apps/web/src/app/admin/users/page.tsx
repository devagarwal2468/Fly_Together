import { Users } from 'lucide-react';
import type { Metadata } from 'next';
import { Suspense } from 'react';
import { maskPhone } from '@/components/admin/admin-format';
import { AdminPageHeader, AdminSkeleton } from '@/components/admin/page-header';
import { Badge } from '@/components/ui/badge';
import { ButtonLink } from '@/components/ui/button';
import { EmptyState } from '@/components/ui/empty-state';
import { ServiceUnavailable } from '@/components/ui/service-unavailable';
import { formatShortDateTime } from '@/lib/format';
import { getAdminUsers } from '@/lib/server/api/admin';
import { requireAdmin } from '@/lib/server/session';

export const metadata: Metadata = { title: 'Admin · Users' };

type SP = Promise<Record<string, string | string[] | undefined>>;

async function UserTable({ searchParams }: { searchParams: SP }) {
  const user = await requireAdmin('/admin/users');
  if (!user) return <ServiceUnavailable retryHref="/admin/users" />;
  const sp = await searchParams;
  const raw = Array.isArray(sp.cursor) ? sp.cursor[0] : sp.cursor;
  const cursor = raw?.slice(0, 200);
  const res = await getAdminUsers({ cursor, limit: 25 });
  if (!res.ok)
    return (
      <ServiceUnavailable
        title="Users could not be loaded"
        retryHref="/admin/users"
        requestId={res.error.requestId}
      />
    );
  if (res.data.items.length === 0) {
    return (
      <EmptyState icon={<Users aria-hidden />} title="No users yet">
        Accounts appear here after registration.
      </EmptyState>
    );
  }
  return (
    <div className="space-y-4">
      <div className="overflow-x-auto rounded-xl border border-gray-200 bg-white">
        <table className="w-full min-w-[40rem] text-sm">
          <caption className="sr-only">Registered users, newest first</caption>
          <thead>
            <tr className="bg-gray-50 text-left text-xs font-semibold text-gray-600">
              <th scope="col" className="px-4 py-3">
                Name
              </th>
              <th scope="col" className="px-4 py-3">
                Email
              </th>
              <th scope="col" className="px-4 py-3">
                Phone
              </th>
              <th scope="col" className="px-4 py-3">
                Home city
              </th>
              <th scope="col" className="px-4 py-3">
                Role
              </th>
              <th scope="col" className="px-4 py-3">
                Joined
              </th>
            </tr>
          </thead>
          <tbody className="divide-y divide-gray-200">
            {res.data.items.map((u) => (
              <tr key={u.id} className="hover:bg-gray-50">
                <th scope="row" className="px-4 py-3 text-left font-semibold text-navy-900">
                  {u.name}
                </th>
                <td className="px-4 py-3 text-navy-900">{u.email}</td>
                <td className="px-4 py-3 tabular-nums text-gray-700">{maskPhone(u.phone)}</td>
                <td className="px-4 py-3 text-gray-700">{u.homeCityCode ?? '—'}</td>
                <td className="px-4 py-3">
                  {u.role === 'ADMIN' ? (
                    <Badge tone="navy">Admin</Badge>
                  ) : (
                    <Badge tone="neutral">Traveller</Badge>
                  )}
                </td>
                <td className="px-4 py-3 whitespace-nowrap text-gray-700">
                  {formatShortDateTime(u.createdAt)}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <div className="flex justify-between gap-3">
        {cursor ? (
          <ButtonLink href="/admin/users" variant="ghost" size="sm">
            First page
          </ButtonLink>
        ) : (
          <span />
        )}
        {res.data.nextCursor ? (
          <ButtonLink
            href={`/admin/users?cursor=${encodeURIComponent(res.data.nextCursor)}`}
            variant="secondary"
            size="sm"
          >
            Next page
          </ButtonLink>
        ) : null}
      </div>
    </div>
  );
}

export default function AdminUsersPage({ searchParams }: { searchParams: SP }) {
  return (
    <div className="space-y-6">
      <AdminPageHeader
        title="Users"
        description="Phone numbers are masked. Use the group passenger list when you need to contact a member."
      />
      <Suspense fallback={<AdminSkeleton />}>
        <UserTable searchParams={searchParams} />
      </Suspense>
    </div>
  );
}
