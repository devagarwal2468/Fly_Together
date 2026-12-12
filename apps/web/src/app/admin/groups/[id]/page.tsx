import { ArrowLeft, ExternalLink, FlaskConical, ShieldAlert } from 'lucide-react';
import type { Metadata } from 'next';
import Link from 'next/link';
import { notFound } from 'next/navigation';
import { Suspense, type ReactNode } from 'react';
import { GroupEditForm } from '@/components/admin/group-edit-form';
import { AdminSkeleton } from '@/components/admin/page-header';
import { PassengerTable } from '@/components/admin/passenger-table';
import { QuoteForm } from '@/components/admin/quote-form';
import { StatusTransitions } from '@/components/admin/status-transitions';
import { FareBreakdown } from '@/components/groups/fare-breakdown';
import { RouteLine } from '@/components/groups/route-line';
import { SeatProgress } from '@/components/groups/seat-progress';
import { StatusTimeline } from '@/components/groups/status-timeline';
import { Alert } from '@/components/ui/alert';
import { Badge } from '@/components/ui/badge';
import { ServiceUnavailable } from '@/components/ui/service-unavailable';
import { StatusPill } from '@/components/ui/status-pill';
import { cityShortName } from '@/lib/cities';
import { formatDeadline, formatTravelDate } from '@/lib/format';
import { getAdminGroup, getAdminPassengers } from '@/lib/server/api/admin';
import { requireAdmin } from '@/lib/server/session';
import { asGroupStatus } from '@/lib/status';

export const metadata: Metadata = { title: 'Admin · Group' };

function Panel({
  title,
  description,
  children,
  id,
}: {
  title: string;
  description?: ReactNode;
  children: ReactNode;
  id: string;
}) {
  return (
    <section aria-labelledby={id} className="rounded-xl border border-gray-200 bg-white p-5 sm:p-6">
      <h2 id={id} className="text-h4">
        {title}
      </h2>
      {description ? <p className="mt-1 text-sm text-gray-600">{description}</p> : null}
      <div className="mt-5">{children}</div>
    </section>
  );
}

async function Passengers({ id }: { id: string }) {
  const res = await getAdminPassengers(id);
  if (!res.ok)
    return (
      <ServiceUnavailable
        title="Passengers could not be loaded"
        retryHref={`/admin/groups/${id}`}
        requestId={res.error.requestId}
      />
    );
  if (res.data.length === 0)
    return <p className="text-sm text-gray-600">Nobody has joined this group yet.</p>;
  return (
    <PassengerTable
      rows={res.data.map((p, i) => ({
        key: p.memberId ?? `${p.userId}-${i}`,
        fullName: p.fullName,
        passengerNames: p.passengerNames ?? null,
        seats: p.seats,
        contactPhone: p.contactPhone,
        status: p.status,
        quoteDecision: p.quoteDecision,
        joinedAt: p.joinedAt,
      }))}
    />
  );
}

async function GroupAdmin({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const user = await requireAdmin(`/admin/groups/${id}`);
  if (!user) return <ServiceUnavailable retryHref={`/admin/groups/${id}`} />;
  const res = await getAdminGroup(id);
  if (!res.ok) {
    if (res.error.status === 404) notFound();
    return (
      <ServiceUnavailable
        title="This group could not be loaded"
        retryHref={`/admin/groups/${id}`}
        requestId={res.error.requestId}
      />
    );
  }
  const g = res.data;
  const status = asGroupStatus(g.status);
  const route = `${g.originCode}→${g.destinationCode}, ${formatTravelDate(g.travelDate)}`;

  return (
    <div className="space-y-6">
      <div className="space-y-4">
        <Link
          href="/admin/groups"
          className="inline-flex min-h-11 items-center gap-1.5 text-sm font-semibold text-navy-600 hover:text-navy-800"
        >
          <ArrowLeft aria-hidden className="size-4" /> All groups
        </Link>
        <div className="rounded-xl border border-gray-200 bg-white p-5 sm:p-6">
          <div className="flex flex-wrap items-start justify-between gap-4">
            <div className="min-w-0 flex-1 space-y-2">
              <RouteLine from={g.originCode} to={g.destinationCode} className="max-w-sm" />
              <h1 className="font-sans text-lg font-semibold text-navy-900">{g.title}</h1>
              <p className="text-sm text-gray-600">
                {cityShortName(g.originCode)} → {cityShortName(g.destinationCode)} ·{' '}
                {formatTravelDate(g.travelDate)}
                {g.returnDate ? ` · return ${formatTravelDate(g.returnDate)}` : ''}
                {g.preferredAirline ? ` · prefers ${g.preferredAirline}` : ''} · joining closes{' '}
                {formatDeadline(g.bookingDeadline)}
              </p>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              {g.isDemo ? (
                <Badge tone="warning" icon={<FlaskConical aria-hidden />}>
                  Demo data
                </Badge>
              ) : null}
              <StatusPill status={status} />
              <Link
                href={`/groups/${g.id}`}
                className="inline-flex min-h-11 items-center gap-1 text-sm font-semibold text-navy-600 hover:text-navy-800"
              >
                Public page <ExternalLink aria-hidden className="size-3.5" />
              </Link>
            </div>
          </div>
          <div className="mt-5 max-w-xl">
            <SeatProgress
              seatsTaken={g.seatsTaken}
              targetSize={g.targetSize}
              minGroupSize={g.minGroupSize}
            />
          </div>
        </div>
      </div>

      <Panel
        id="workflow"
        title="Workflow"
        description="Only the transitions the workflow allows from the current stage are offered."
      >
        <div className="mb-6 hidden md:block">
          <StatusTimeline status={status} />
        </div>
        <div className="mb-5 md:hidden">
          <StatusTimeline status={status} compact />
        </div>
        <StatusTransitions
          groupId={g.id}
          status={status}
          route={route}
          seatsTaken={g.seatsTaken}
          minGroupSize={g.minGroupSize}
          hasActiveQuote={Boolean(g.activeQuote)}
        />
      </Panel>

      <div className="grid gap-6 xl:grid-cols-2">
        <Panel
          id="details"
          title="Group details and estimates"
          description="Estimates are shown to travellers with an Estimate badge and the basis you record."
        >
          <GroupEditForm
            group={{
              id: g.id,
              title: g.title,
              minGroupSize: g.minGroupSize,
              targetSize: g.targetSize,
              estimatedIndividualFare: g.estimatedIndividualFare,
              individualFareBasis: g.individualFareBasis,
              individualFareObservedAt: g.individualFareObservedAt,
              targetGroupFare: g.targetGroupFare,
              bookingDeadline: g.bookingDeadline,
              isDemo: g.isDemo,
            }}
          />
        </Panel>
        <div className="space-y-6">
          {g.activeQuote ? (
            <Panel
              id="active-quote"
              title={`Active quote · ${g.activeQuote.airline}`}
              description="What members see now (one seat)."
            >
              <FareBreakdown group={g} />
            </Panel>
          ) : null}
          <Panel
            id="quote"
            title={g.activeQuote ? 'Replace with a new quote' : 'Add an airline quote'}
            description="Enter the airline's offer exactly as received. Amounts in rupees, times in IST."
          >
            <QuoteForm groupId={g.id} />
          </Panel>
        </div>
      </div>

      <Panel id="passengers" title="Passengers">
        <Alert tone="warning" title="Admin-only personal data" className="mb-5">
          Names and phone numbers are visible only to admins, for sending the manifest to the
          airline and contacting members about their booking. Reveal a number only when you need it,
          and never copy this list elsewhere.
        </Alert>
        <Suspense fallback={<div className="h-40 rounded-lg bg-gray-100" aria-hidden />}>
          <Passengers id={g.id} />
        </Suspense>
      </Panel>
      <p className="flex items-center gap-1.5 text-xs text-gray-600">
        <ShieldAlert aria-hidden className="size-3.5" /> Signed in as {user.name}. Changes are
        re-checked by the groups service.
      </p>
    </div>
  );
}

export default function AdminGroupPage({ params }: { params: Promise<{ id: string }> }) {
  return (
    <Suspense fallback={<AdminSkeleton />}>
      <GroupAdmin params={params} />
    </Suspense>
  );
}
