import { maskIndianMobile } from '@ft/contracts';
import type { Metadata } from 'next';
import Link from 'next/link';
import { Suspense } from 'react';
import { AuthCard, AuthCardSkeleton } from '@/components/auth/auth-card';
import { PhoneCodeForm, PhoneNumberForm } from '@/components/phone/verify-phone';
import { Alert } from '@/components/ui/alert';
import { ButtonLink } from '@/components/ui/button';
import { ServiceUnavailable } from '@/components/ui/service-unavailable';
import { verifyPhoneHref } from '@/lib/phone-verification';
import { safeNextPath } from '@/lib/safe-path';
import { getPendingPhoneVerification } from '@/lib/server/api/me';
import { requireUser } from '@/lib/server/session';

export const metadata: Metadata = {
  title: 'Verify your mobile number',
  description: 'Verify your mobile number to start or join a travel group.',
};

const first = (v: string | string[] | undefined) => (Array.isArray(v) ? v[0] : v);

async function VerifyBody({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const sp = await searchParams;
  const next = safeNextPath(first(sp.next));
  const changing = first(sp.change) === '1';
  const user = await requireUser(verifyPhoneHref(next, { change: changing }));
  const here = verifyPhoneHref(next, { change: changing });
  if (!user) return <ServiceUnavailable retryHref={here} />;
  const pending = changing ? null : await getPendingPhoneVerification();
  if (pending && !pending.ok) {
    return <ServiceUnavailable retryHref={here} requestId={pending.error.requestId} />;
  }

  const devNotice =
    process.env.NODE_ENV === 'development' ? (
      <Alert tone="info" className="mb-5" title="Development mode: no text message is sent">
        The code is printed in the terminal that runs <code>npm run dev</code>.
      </Alert>
    ) : null;

  if (pending?.data) {
    return (
      <>
        {devNotice}
        <PhoneCodeForm next={next} {...pending.data} />
      </>
    );
  }
  if (user.phoneVerifiedAt && user.phone && !changing) {
    return (
      <div className="space-y-5">
        <Alert tone="success" role="status" title="Your mobile number is verified">
          {maskIndianMobile(user.phone)} is verified on this account. You can start and join groups.
        </Alert>
        <ButtonLink href={next} variant="primary" size="lg" block>
          Continue
        </ButtonLink>
        <p className="text-center text-sm">
          <Link
            href={verifyPhoneHref(next, { change: true })}
            className="font-semibold text-navy-600 underline underline-offset-2"
          >
            Verify a different number
          </Link>
        </p>
      </div>
    );
  }
  return (
    <>
      {devNotice}
      <PhoneNumberForm next={next} />
    </>
  );
}

export default function VerifyPhonePage({ searchParams }: PageProps<'/verify-phone'>) {
  return (
    <AuthCard
      title="Verify your mobile number"
      subtitle="Groups hold seats for real travellers, so every member verifies one Indian mobile number. We send a 6-digit code by text message."
      footer={
        <p>
          Other members never see your number; our operations team can. See the{' '}
          <Link href="/legal/privacy" className="underline underline-offset-2">
            Privacy policy
          </Link>
          .
        </p>
      }
    >
      <Suspense fallback={<AuthCardSkeleton />}>
        <VerifyBody searchParams={searchParams} />
      </Suspense>
    </AuthCard>
  );
}
