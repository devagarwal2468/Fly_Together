import { io } from 'next/cache';
import { isOpenForJoining, isOpenForLeaving } from '@ft/domain';
import { CalendarDays, CircleCheck, FlaskConical, Plane, Users } from 'lucide-react';
import type { Metadata } from 'next';
import { notFound } from 'next/navigation';
import { Suspense } from 'react';
import { Countdown } from '@/components/groups/countdown';
import { FareBreakdown } from '@/components/groups/fare-breakdown';
import { JoinForm } from '@/components/groups/join-form';
import { VerifyPhoneCallout } from '@/components/phone/verify-phone-callout';
import { LeaveGroupButton } from '@/components/groups/leave-group';
import { QuoteResponseForm } from '@/components/groups/quote-response-form';
import { RefundSummary } from '@/components/groups/refund-summary';
import { RouteLine } from '@/components/groups/route-line';
import { DestinationPhoto } from '@/components/ui/destination-photo';
import { cityPhoto, shortCredit } from '@/lib/images';
import { SeatProgress } from '@/components/groups/seat-progress';
import { ShareButton } from '@/components/groups/share-button';
import { StatusTimeline } from '@/components/groups/status-timeline';
import { Alert } from '@/components/ui/alert';
import { Badge } from '@/components/ui/badge';
import { ButtonLink } from '@/components/ui/button';
import { Money } from '@/components/ui/money';
import { ServiceUnavailable } from '@/components/ui/service-unavailable';
import { StatusPill } from '@/components/ui/status-pill';
import { ToastProvider } from '@/components/ui/toast';
import { cityShortName } from '@/lib/cities';
import { perPersonFares } from '@/lib/fares';
import { formatDeadline, formatTravelDate, formatTravelDateLong, pluralize } from '@/lib/format';
import { nextStep } from '@/lib/next-step';
import { asGroupStatus } from '@/lib/status';
import { getGroup, getGroupMembers } from '@/lib/server/api/groups';
import type { Group, GroupMembers } from '@/lib/server/api/schemas';
import { getSession } from '@/lib/server/session';

export const metadata: Metadata = {
  title: 'Travel group',
  description: 'Group status, fares and how to join.',
};

function Section({
  id,
  title,
  children,
  aside,
}: {
  id: string;
  title: string;
  children: React.ReactNode;
  aside?: React.ReactNode;
}) {
  return (
    <section
      aria-labelledby={id}
      className="rounded-xl border border-gray-200 bg-white p-5 shadow-xs sm:p-6"
    >
      <div className="flex items-start justify-between gap-4">
        <h2 id={id} className="text-h4">
          {title}
        </h2>
        {aside}
      </div>
      <div className="mt-4">{children}</div>
    </section>
  );
}

function PricePanel({ group }: { group: Group }) {
  const f = perPersonFares(group);
  if (f.groupAllIn == null) {
    return (
      <p className="text-sm text-gray-600">
        No group fare yet. You will see the airline&apos;s price before you decide anything.
      </p>
    );
  }
  return (
    <div>
      <p className="text-sm text-gray-600">
        {f.groupKind === 'quote' ? 'Airline quote, per person' : 'Group target, per person'}
      </p>
      <div className="mt-1">
        {f.groupKind === 'quote' && group.activeQuote ? (
          <Money
            amount={f.groupAllIn}
            kind="quote"
            size="lg"
            validUntil={group.activeQuote.validUntil}
          />
        ) : (
          <Money
            amount={f.groupAllIn}
            kind="estimate"
            size="lg"
            basis="Target group fare set by our team, plus our service fee"
          />
        )}
      </div>
      <p className="mt-1 text-xs text-gray-600">
        All-inclusive: fare + <Money amount={f.fee} size="inline" /> service fee
      </p>
      {f.isSaving && f.saving != null && f.solo != null ? (
        <p className="mt-3 rounded-lg bg-success-50 px-3 py-2 text-sm text-success-800 ring-1 ring-success-100">
          <span className="font-semibold">
            Save ~
            <Money
              amount={f.saving}
              size="inline"
              className="[&>[data-money]]:text-success-800"
            />{' '}
            per person
          </span>{' '}
          <span className="text-success-700">
            vs about{' '}
            <Money amount={f.solo} size="inline" className="[&>[data-money]]:text-success-700" />{' '}
            flying solo (estimate)
          </span>
        </p>
      ) : null}
    </div>
  );
}

function MembersList({ members, isMember }: { members: GroupMembers | null; isMember: boolean }) {
  if (!members) return <p className="text-sm text-gray-600">Member list unavailable right now.</p>;
  return (
    <div className="space-y-3">
      <p className="text-sm text-navy-900">
        <span className="font-semibold">{pluralize(members.count, 'member')}</span>{' '}
        <span className="text-gray-600">in this group</span>
      </p>
      {members.members && members.members.length > 0 ? (
        <ul className="flex flex-wrap gap-2">
          {members.members.map((m, i) => (
            <li
              key={`${m.displayName}-${i}`}
              className="inline-flex items-center gap-2 rounded-full border border-gray-200 bg-gray-50 py-1 pr-3 pl-1 text-sm"
            >
              <span
                aria-hidden
                className="grid size-6 place-items-center rounded-full bg-navy-100 text-xs font-bold text-navy-800"
              >
                {m.displayName[0]?.toUpperCase() ?? 'T'}
              </span>
              {m.displayName}
              <span className="text-gray-600">· {m.seats}</span>
            </li>
          ))}
        </ul>
      ) : (
        <p className="text-sm text-gray-600">
          {isMember
            ? 'Members who choose to share their name appear here as first name and initial.'
            : 'Names are visible only to members, and only for those who chose to share them.'}
        </p>
      )}
    </div>
  );
}

async function GroupDetail({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  await io(); // deadlines and quote validity are compared with the request time
  const [{ id }, sp] = await Promise.all([params, searchParams]);
  if (!/^[A-Za-z0-9_-]{1,64}$/.test(id)) notFound();
  const [groupRes, membersRes, session] = await Promise.all([
    getGroup(id),
    getGroupMembers(id),
    getSession(),
  ]);
  if (!groupRes.ok) {
    if (groupRes.error.status === 404 || groupRes.error.status === 400) notFound();
    return (
      <div className="container-page py-10">
        <ServiceUnavailable
          title="We couldn't load this group"
          retryHref={`/groups/${id}`}
          requestId={groupRes.error.requestId}
        />
      </div>
    );
  }
  const group = groupRes.data;
  const members = membersRes.ok ? membersRes.data : null;
  const status = asGroupStatus(group.status);
  const member = group.myMembership ?? null;
  const signedIn = session.status === 'authenticated';
  const joinable = isOpenForJoining(status);
  const seatsLeft = Math.max(group.targetSize - group.seatsTaken, 0);
  const route = `${group.originCode}→${group.destinationCode}, ${formatTravelDate(group.travelDate)}`;
  const step = nextStep(group);
  const quote = group.activeQuote ?? null;
  const awaitingResponse = Boolean(
    member &&
    quote &&
    !member.quoteDecision &&
    (status === 'QUOTE_RECEIVED' || status === 'PASSENGER_CONFIRMATION'),
  );
  const f = perPersonFares(group);

  const whatNext = (
    <dl className="space-y-2">
      <div>
        <dt className="font-semibold">What happens now</dt>
        <dd>{step.now}</dd>
      </div>
      <div>
        <dt className="font-semibold">What you need to do</dt>
        <dd>{step.you}</dd>
      </div>
    </dl>
  );

  let actionPanel: React.ReactNode;
  if (awaitingResponse && member && quote) {
    actionPanel = (
      <>
        <Alert tone="warning" title="Action needed">
          Respond to the airline quote
          {quote.validUntil ? ` by ${formatDeadline(quote.validUntil)}` : ''}.
        </Alert>
        <QuoteResponseForm
          groupId={group.id}
          seats={member.seats}
          nameDeadline={
            quote.nameSubmissionDeadline ? formatDeadline(quote.nameSubmissionDeadline) : null
          }
        />
      </>
    );
  } else if (member) {
    actionPanel = (
      <div className="space-y-4">
        <div className="flex items-center gap-3 rounded-lg bg-success-50 p-4 text-success-800">
          <CircleCheck aria-hidden className="size-6 shrink-0" />
          <div>
            <p className="font-semibold">You&apos;re in · {pluralize(member.seats, 'seat')}</p>
            <p className="text-sm">
              {member.quoteDecision === 'CONFIRM'
                ? 'You confirmed the airline quote.'
                : member.quoteDecision === 'REJECT'
                  ? 'You declined the airline quote.'
                  : 'We will notify you at every stage.'}
            </p>
          </div>
        </div>
        <ShareButton title={group.title} path={`/groups/${group.id}`} />
        {isOpenForLeaving(status) ? (
          <LeaveGroupButton groupId={group.id} routeLabel={route} />
        ) : null}
      </div>
    );
  } else if (!joinable) {
    actionPanel = (
      <p className="text-sm text-gray-600">
        {status === 'CANCELLED'
          ? 'This group is closed.'
          : 'This group is no longer taking new travellers.'}{' '}
        <a
          className="font-semibold text-navy-600 underline underline-offset-2"
          href={`/search?from=${group.originCode}&to=${group.destinationCode}&date=${group.travelDate}&tolerance=3`}
        >
          Find another group on this route
        </a>
        .
      </p>
    );
  } else if (seatsLeft === 0) {
    actionPanel = <p className="text-sm text-gray-600">This group is full.</p>;
  } else if (!signedIn) {
    actionPanel = (
      <div className="space-y-3">
        <ButtonLink
          href={`/login?next=${encodeURIComponent(`/groups/${group.id}#join`)}`}
          variant="accent"
          size="lg"
          block
        >
          Sign in to join
        </ButtonLink>
        <p className="text-center text-sm text-gray-600">
          New here?{' '}
          <a
            className="font-semibold text-navy-600 underline underline-offset-2"
            href={`/register?next=${encodeURIComponent(`/groups/${group.id}#join`)}`}
          >
            Create a free account
          </a>
        </p>
      </div>
    );
  } else if (session.status === 'authenticated' && !session.user.phoneVerifiedAt) {
    // F6: joining needs a verified mobile number; come back to this panel afterwards.
    actionPanel = <VerifyPhoneCallout next={`/groups/${group.id}#join`} purpose="join" />;
  } else {
    actionPanel = <JoinForm groupId={group.id} maxSeats={seatsLeft} />;
  }

  const destPhoto = cityPhoto(group.destinationCode);
  const cityCredit = destPhoto ? shortCredit(destPhoto) : null;

  return (
    <ToastProvider>
      {sp.created ? (
        <div className="container-page pt-6">
          <Alert tone="success" role="status" title="Your group is live">
            Share the link with family and friends on this route. We will notify you as people join.
          </Alert>
        </div>
      ) : null}
      <div className="relative isolate overflow-hidden bg-navy-950 text-white">
        <DestinationPhoto code={group.destinationCode} sizes="100vw" priority className="-z-10" />
        <div
          aria-hidden
          className="absolute inset-0 -z-10 bg-gradient-to-r from-navy-950/90 via-navy-950/65 to-navy-950/25"
        />
        <div
          aria-hidden
          className="absolute inset-x-0 bottom-0 -z-10 h-2/3 bg-gradient-to-t from-navy-950/80 to-transparent"
        />
        <div className="container-page pt-10 pb-10 sm:pt-16 sm:pb-12 lg:pt-24">
          <div className="flex flex-wrap items-center gap-2 [&>*]:shadow-sm">
            <StatusPill status={status} actionNeeded={awaitingResponse} />
            {group.isDemo ? (
              <Badge tone="warning" icon={<FlaskConical aria-hidden />}>
                Demo data
              </Badge>
            ) : null}
          </div>
          <h1 className="mt-4 text-h2 text-white sm:text-h1">{group.title}</h1>
          <RouteLine
            from={group.originCode}
            to={group.destinationCode}
            size="lg"
            inverse
            className="mt-5 max-w-xl"
          />
          <div className="mt-2 flex max-w-xl justify-between text-sm text-white/85">
            <span>{cityShortName(group.originCode)}</span>
            <span>{cityShortName(group.destinationCode)}</span>
          </div>
          <ul className="mt-6 flex flex-wrap gap-x-6 gap-y-2 text-sm text-white">
            <li className="flex items-center gap-2">
              <CalendarDays aria-hidden className="size-4 text-blue-300" />
              <time dateTime={group.travelDate}>{formatTravelDateLong(group.travelDate)}</time>
              {group.returnDate ? (
                <span className="text-white/80">
                  · return{' '}
                  <time dateTime={group.returnDate}>{formatTravelDate(group.returnDate)}</time>
                </span>
              ) : (
                <span className="text-white/80">· one way</span>
              )}
            </li>
            <li className="flex items-center gap-2">
              <Users aria-hidden className="size-4 text-blue-300" />
              Minimum {group.minGroupSize}, up to {group.targetSize} travellers
            </li>
            {group.preferredAirline ? (
              <li className="flex items-center gap-2">
                <Plane aria-hidden className="size-4 text-blue-300" />
                Preference: {group.preferredAirline} (not a partnership)
              </li>
            ) : null}
          </ul>
        </div>
        {cityCredit ? (
          <p className="absolute right-3 bottom-2 max-w-[70%] truncate text-xs text-white/70">
            Photo: {cityCredit}
          </p>
        ) : null}
      </div>

      <div className="container-page grid gap-6 py-8 lg:grid-cols-12 lg:gap-8 lg:py-10">
        <div className="space-y-6 lg:col-span-8">
          <Section id="progress-title" title="Group progress">
            <StatusTimeline status={status} currentDetail={whatNext} />
            <div className="mt-6 hidden rounded-lg bg-navy-50 p-4 text-sm text-navy-800 md:block">
              {whatNext}
            </div>
          </Section>
          <Section id="seats-title" title="Travellers">
            <SeatProgress
              seatsTaken={group.seatsTaken}
              targetSize={group.targetSize}
              minGroupSize={group.minGroupSize}
            />
            <div className="mt-5 border-t border-gray-100 pt-5">
              <MembersList members={members} isMember={Boolean(member)} />
            </div>
          </Section>
          <Section id="fares-title" title="Price breakdown">
            <FareBreakdown group={group} />
          </Section>
          <Section id="policy-title" title="Refunds and cancellations">
            <RefundSummary />
          </Section>
        </div>

        <aside id="join" aria-labelledby="join-title" className="scroll-mt-24 lg:col-span-4">
          <div className={awaitingResponse ? 'space-y-5' : 'space-y-5 lg:sticky lg:top-[88px]'}>
            <div className="space-y-5 rounded-2xl border border-gray-200 bg-white p-5 shadow-lg sm:p-6">
              <h2 id="join-title" className="sr-only">
                {member ? 'Your place in this group' : 'Join this group'}
              </h2>
              <PricePanel group={group} />
              {joinable ? <Countdown deadline={group.bookingDeadline} /> : null}
              <div className="border-t border-gray-100 pt-5">{actionPanel}</div>
            </div>
          </div>
        </aside>
      </div>

      {/* Mobile sticky action bar (replaces the bottom nav on this page). */}
      <div
        data-replaces-bottom-nav
        className="fixed inset-x-0 bottom-0 z-[45] border-t border-gray-200 bg-white shadow-up safe-bottom lg:hidden"
      >
        <div className="container-page flex h-[72px] items-center justify-between gap-4">
          <div className="min-w-0">
            {f.groupAllIn != null ? (
              <Money
                amount={f.groupAllIn}
                kind={f.groupKind === 'quote' ? 'quote' : 'estimate'}
                per="person"
                size="md"
                hideBadge
              />
            ) : (
              <span className="text-sm font-medium text-gray-600">Fare not set yet</span>
            )}
            <p className="truncate text-xs text-gray-600">
              {f.groupKind === 'quote' ? 'Airline quote' : f.groupAllIn != null ? 'Estimate' : ''}
              {f.groupAllIn != null ? ' · ' : ''}
              {group.seatsTaken}/{group.targetSize} joined
            </p>
          </div>
          <ButtonLink href="#join" variant="primary" className="shrink-0">
            {awaitingResponse
              ? 'Respond to quote'
              : member
                ? 'Your seats'
                : joinable
                  ? 'Join'
                  : 'Details'}
          </ButtonLink>
        </div>
      </div>
      <div aria-hidden className="h-[72px] lg:hidden" />
    </ToastProvider>
  );
}

function DetailSkeleton() {
  return (
    <div aria-busy="true" aria-label="Loading group">
      <div className="border-b border-gray-200 bg-navy-50/50">
        <div className="container-page space-y-4 py-10">
          <div className="h-5 w-24 rounded bg-gray-100" />
          <div className="h-10 w-2/3 rounded-md bg-gray-100" />
          <div className="h-12 w-full max-w-xl rounded-md bg-gray-100" />
        </div>
      </div>
      <div className="container-page grid gap-6 py-10 lg:grid-cols-12">
        <div className="space-y-6 lg:col-span-8">
          <div className="h-48 rounded-xl bg-gray-100" />
          <div className="h-40 rounded-xl bg-gray-100" />
        </div>
        <div className="h-80 rounded-2xl bg-gray-100 lg:col-span-4" />
      </div>
    </div>
  );
}

export default function GroupPage({ params, searchParams }: PageProps<'/groups/[id]'>) {
  return (
    <Suspense fallback={<DetailSkeleton />}>
      <GroupDetail params={params} searchParams={searchParams} />
    </Suspense>
  );
}
