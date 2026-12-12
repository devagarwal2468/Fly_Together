import type { Metadata } from 'next';
import Link from 'next/link';
import { redirect } from 'next/navigation';
import { Suspense } from 'react';
import { AuthCard, AuthCardSkeleton } from '@/components/auth/auth-card';
import { RegisterForm } from '@/components/auth/register-form';
import { safeNextPath } from '@/lib/safe-path';
import { getSession } from '@/lib/server/session';

export const metadata: Metadata = {
  title: 'Create an account',
  description: 'Create a FlyTogether India account to join or start travel groups.',
};

async function RegisterBody({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const sp = await searchParams;
  const next = safeNextPath(sp.next, '');
  const session = await getSession();
  if (session.status === 'authenticated') redirect(next || '/dashboard');
  return <RegisterForm next={next} />;
}

export default function RegisterPage({ searchParams }: PageProps<'/register'>) {
  return (
    <AuthCard
      title="Create your account"
      subtitle="Free to join. You only decide to travel after you see a real airline quote."
      footer={
        <>
          Already have an account?{' '}
          <Link href="/login" className="font-semibold text-navy-600 underline underline-offset-2">
            Sign in
          </Link>
        </>
      }
    >
      <Suspense fallback={<AuthCardSkeleton />}>
        <RegisterBody searchParams={searchParams} />
      </Suspense>
    </AuthCard>
  );
}
