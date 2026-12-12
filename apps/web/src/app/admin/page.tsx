import type { Metadata } from 'next';
import { Suspense } from 'react';
import { ChartCard } from '@/components/admin/chart-card';
import {
  funnelBars,
  percent,
  statusBars,
  topRoutes,
  weekPoints,
} from '@/components/admin/chart-data';
import { Columns, HBars } from '@/components/admin/overview-charts';
import { AdminPageHeader, AdminSkeleton } from '@/components/admin/page-header';
import { StatTile } from '@/components/admin/stat-tile';
import { ServiceUnavailable } from '@/components/ui/service-unavailable';
import { formatCompactNumber, formatCount } from '@/lib/format';
import { getAdminOverview } from '@/lib/server/api/admin';
import { requireAdmin } from '@/lib/server/session';

export const metadata: Metadata = { title: 'Admin overview' };

const num = (n: number) => (n >= 100_000 ? formatCompactNumber(n) : formatCount(n));

async function Overview() {
  const user = await requireAdmin('/admin');
  if (!user) return <ServiceUnavailable retryHref="/admin" />;
  const res = await getAdminOverview();
  if (!res.ok) {
    return (
      <ServiceUnavailable
        title="Analytics are unavailable right now"
        retryHref="/admin"
        requestId={res.error.requestId}
      >
        <p>The gateway could not compose the overview. Group and user management may still work.</p>
      </ServiceUnavailable>
    );
  }
  const { users, groups } = res.data;
  const status = groups ? statusBars(groups.groupsByStatus) : [];
  const funnel = groups ? funnelBars(groups.conversion) : [];
  const routes = groups ? topRoutes(groups.popularRoutes, 8) : [];
  const weeks = groups ? weekPoints(groups.groupsCreatedPerWeek) : [];

  return (
    <div className="space-y-6">
      <ul className="grid grid-cols-2 gap-3 sm:gap-4 xl:grid-cols-4">
        <li>
          <StatTile
            label="Active groups"
            value={groups ? num(groups.activeGroups) : '—'}
            sub={
              groups
                ? `of ${formatCount(groups.totalGroups)} created`
                : 'Groups service unavailable'
            }
          />
        </li>
        <li>
          <StatTile
            label="Travellers grouped"
            value={groups ? num(groups.passengersGrouped) : '—'}
            sub="Seats held by active members"
          />
        </li>
        <li>
          <StatTile
            label="Registered users"
            value={users ? num(users.totalUsers) : '—'}
            sub={
              users
                ? `+${formatCount(users.newUsersLast7Days)} in the last 7 days`
                : 'Identity service unavailable'
            }
          />
        </li>
        <li>
          <StatTile
            label="Groups booked"
            value={groups ? num(groups.conversion.booked) : '—'}
            sub={
              groups
                ? `${percent(groups.conversion.booked, groups.conversion.created)} of groups created`
                : undefined
            }
          />
        </li>
      </ul>

      {groups ? (
        <div className="grid gap-4 xl:grid-cols-2">
          <ChartCard
            title="Groups by stage"
            description="Current status of every group, in workflow order."
            columns={['Stage', 'Groups']}
            rows={status}
            empty={status.every((b) => b.value === 0)}
          >
            <HBars data={status} unit="groups" />
          </ChartCard>
          <ChartCard
            title="Conversion"
            description="Groups that ever reached each stage."
            columns={['Stage', 'Groups']}
            rows={funnel.map((b) => ({ ...b, extra: percent(b.value, groups.conversion.created) }))}
            empty={groups.conversion.created === 0}
          >
            <HBars data={funnel} unit="groups" />
          </ChartCard>
          <ChartCard
            title="Popular routes"
            description="Seats held per route; routes beyond the top 8 are grouped as Other."
            columns={['Route', 'Seats']}
            rows={routes}
            empty={routes.length === 0}
          >
            <HBars data={routes} unit="seats" />
          </ChartCard>
          <ChartCard
            title="Groups created per week"
            description="Weeks start on Monday (IST)."
            columns={['Week of', 'Groups']}
            rows={weeks}
            empty={weeks.length === 0}
          >
            <Columns data={weeks} unit="groups created" />
          </ChartCard>
        </div>
      ) : (
        <ServiceUnavailable title="Group analytics are unavailable" retryHref="/admin" />
      )}
    </div>
  );
}

export default function AdminOverviewPage() {
  return (
    <div className="space-y-6">
      <AdminPageHeader
        title="Overview"
        description="Counts as reported by the identity and groups services. Group figures leave out groups marked as demo data; user counts include seeded demo accounts."
      />
      <Suspense fallback={<AdminSkeleton />}>
        <Overview />
      </Suspense>
    </div>
  );
}
