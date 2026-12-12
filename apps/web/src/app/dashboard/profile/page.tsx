import { maskIndianMobile } from '@ft/contracts';
import type { Metadata } from 'next';
import Link from 'next/link';
import { Suspense } from 'react';
import { DashboardSkeleton } from '@/components/dashboard/page-skeleton';
import {
  DeleteAccount,
  GrantConsentButton,
  ProfileForm,
  WithdrawConsentButton,
} from '@/components/dashboard/profile-forms';
import { Badge } from '@/components/ui/badge';
import { Card } from '@/components/ui/card';
import { ServiceUnavailable } from '@/components/ui/service-unavailable';
import { canGiveAgain } from '@/lib/consents';
import { formatShortDateTime } from '@/lib/format';
import { getConsents } from '@/lib/server/api/me';
import { requireUser } from '@/lib/server/session';

export const metadata: Metadata = { title: 'Profile and privacy' };

const PURPOSES: Record<string, { label: string; detail: string }> = {
  account: {
    label: 'Account and Terms of use',
    detail: 'Needed to hold an account. To withdraw it, delete your account below.',
  },
  'group-booking-data-sharing': {
    label: 'Share booking details with the airline',
    detail:
      'Traveller names and contact details go to the airline only when you confirm a quote. ' +
      'Without it you cannot confirm a quote, and confirmations not yet booked are cancelled.',
  },
};
const purposeLabel = (p: string) =>
  PURPOSES[p] ?? {
    label: p.replace(/[_-]+/g, ' ').replace(/^\w/, (c) => c.toUpperCase()),
    detail: '',
  };

async function Consents() {
  const res = await getConsents();
  if (!res.ok) {
    return (
      <p className="text-sm text-gray-600">
        Consent records are unavailable right now. Please try again later.
      </p>
    );
  }
  const list = res.data;
  if (list.length === 0) return <p className="text-sm text-gray-600">No consent records yet.</p>;
  const giveAgain = canGiveAgain(list);
  return (
    <ul className="divide-y divide-gray-200">
      {list.map((c) => {
        const meta = purposeLabel(c.purpose);
        return (
          <li
            key={c.id}
            className="flex flex-col gap-3 py-4 first:pt-0 last:pb-0 sm:flex-row sm:items-center sm:justify-between"
          >
            <div className="min-w-0">
              <p className="font-medium text-navy-950">{meta.label}</p>
              {meta.detail ? <p className="text-sm text-gray-600">{meta.detail}</p> : null}
              <p className="mt-1 text-xs text-gray-600">
                Given {formatShortDateTime(c.grantedAt)} IST
                {c.policyVersion ? ` · policy ${c.policyVersion}` : ''}
                {c.withdrawnAt ? ` · withdrawn ${formatShortDateTime(c.withdrawnAt)} IST` : ''}
              </p>
            </div>
            {giveAgain.has(c.id) ? (
              <GrantConsentButton purpose={c.purpose} label={meta.label} />
            ) : c.withdrawnAt ? (
              <Badge tone="neutral">Withdrawn</Badge>
            ) : c.purpose === 'account' ? (
              <Badge tone="neutral">Active</Badge>
            ) : (
              <WithdrawConsentButton purpose={c.purpose} label={meta.label} />
            )}
          </li>
        );
      })}
    </ul>
  );
}

async function Profile() {
  const user = await requireUser('/dashboard/profile');
  if (!user) return <ServiceUnavailable retryHref="/dashboard/profile" />;
  return (
    <div className="space-y-8">
      <div>
        <h1 className="text-h2">Profile and privacy</h1>
        <p className="mt-1 text-gray-600">
          Your details, the consents you have given, and your account.
        </p>
      </div>
      <Card className="p-5 sm:p-6">
        <h2 className="text-h3">Your details</h2>
        <div className="mt-5 max-w-lg">
          <ProfileForm
            initial={{
              name: user.name,
              email: user.email,
              // A verified number is shown masked only; the unverified one stays editable.
              phone: user.phoneVerifiedAt ? null : user.phone,
              verifiedPhoneMasked:
                user.phoneVerifiedAt && user.phone ? maskIndianMobile(user.phone) : null,
              homeCityCode: user.homeCityCode,
            }}
          />
        </div>
      </Card>
      <Card className="p-5 sm:p-6">
        <h2 className="text-h3">Consents</h2>
        <p className="mt-1 mb-5 text-sm text-gray-600">
          You can withdraw a consent at any time. The account consent ends when you delete your
          account. Read the{' '}
          <Link
            href="/legal/privacy"
            className="font-medium text-navy-700 underline underline-offset-2"
          >
            Privacy policy
          </Link>
          .
        </p>
        <Suspense
          fallback={
            <div
              className="h-24 rounded-lg bg-gray-100"
              aria-busy="true"
              aria-label="Loading consents"
            />
          }
        >
          <Consents />
        </Suspense>
      </Card>
      <Card className="border-danger-200 p-5 sm:p-6">
        <h2 className="text-h3">Delete account</h2>
        <p className="mt-1 mb-5 text-sm text-gray-600">
          Removes your profile and takes you out of open groups. If something is wrong, you can also{' '}
          <Link
            href="/grievance"
            className="font-medium text-navy-700 underline underline-offset-2"
          >
            raise a grievance
          </Link>
          .
        </p>
        <DeleteAccount />
      </Card>
    </div>
  );
}

export default function ProfilePage() {
  return (
    <Suspense fallback={<DashboardSkeleton label="Loading profile" />}>
      <Profile />
    </Suspense>
  );
}
