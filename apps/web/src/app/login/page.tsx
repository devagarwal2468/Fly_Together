import type { Metadata } from 'next';
import Link from 'next/link';
import { redirect } from 'next/navigation';
import { Suspense } from 'react';
import { AuthCard, AuthCardSkeleton } from '@/components/auth/auth-card';
import { LoginForm } from '@/components/auth/login-form';
import { safeNextPath } from '@/lib/safe-path';
import { getSession } from '@/lib/server/session';

export const metadata: Metadata = {
  title: 'Sign in',
  description: 'Sign in to FlyTogether India.',
};

async function LoginBody({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const sp = await searchParams;
  const next = safeNextPath(sp.next, '');
  const session = await getSession();
  if (session.status === 'authenticated')
    redirect(next || (session.user.role === 'ADMIN' ? '/admin' : '/dashboard'));
  return <LoginForm next={next} />;
}

export default function LoginPage({ searchParams }: PageProps<'/login'>) {
  return (
    <AuthCard
      title="Welcome back"
      subtitle="Sign in to see your groups, quotes and alerts."
      footer={
        <>
          New to FlyTogether?{' '}
          <Link
            href="/register"
            className="font-semibold text-navy-600 underline underline-offset-2"
          >
            Create an account
          </Link>
          <p className="mt-3 text-xs">
            By continuing you agree to the{' '}
            <Link href="/legal/terms" className="underline underline-offset-2">
              Terms
            </Link>{' '}
            and{' '}
            <Link href="/legal/privacy" className="underline underline-offset-2">
              Privacy policy
            </Link>
            .
          </p>
        </>
      }
    >
      <Suspense fallback={<AuthCardSkeleton />}>
        <LoginBody searchParams={searchParams} />
      </Suspense>
    </AuthCard>
  );
}
