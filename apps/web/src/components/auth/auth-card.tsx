import type { ReactNode } from 'react';

export function AuthCard({
  title,
  subtitle,
  children,
  footer,
}: {
  title: string;
  subtitle: ReactNode;
  children: ReactNode;
  footer?: ReactNode;
}) {
  return (
    <div className="bg-gray-50 bg-dot-grid">
      <div className="container-page flex min-h-[calc(100dvh-10rem)] items-start justify-center py-10 sm:items-center sm:py-16">
        <div className="w-full max-w-[26rem]">
          <div className="rounded-2xl border border-gray-200 bg-white p-6 shadow-lg sm:p-8">
            <h1 className="text-h2">{title}</h1>
            <p className="mt-2 text-sm text-gray-600">{subtitle}</p>
            <div className="mt-6">{children}</div>
          </div>
          {footer ? (
            <div className="mt-5 px-2 text-center text-sm text-gray-600">{footer}</div>
          ) : null}
        </div>
      </div>
    </div>
  );
}

export function AuthCardSkeleton() {
  return (
    <div className="space-y-4" aria-hidden>
      {[0, 1].map((i) => (
        <div key={i} className="space-y-2">
          <div className="h-4 w-20 rounded bg-gray-100" />
          <div className="h-11 rounded-md bg-gray-100" />
        </div>
      ))}
      <div className="h-11 rounded-lg bg-gray-100" />
    </div>
  );
}
