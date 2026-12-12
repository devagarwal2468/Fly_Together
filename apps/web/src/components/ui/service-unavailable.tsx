import { CloudOff } from 'lucide-react';
import { EmptyState } from './empty-state';
import { ButtonLink } from './button';

/** Shown when the gateway cannot be reached or answers unexpectedly. Never a blank page. */
export function ServiceUnavailable({
  title = 'This part of FlyTogether is unavailable right now',
  retryHref,
  requestId,
  children,
}: {
  title?: string;
  retryHref?: string;
  requestId?: string;
  children?: React.ReactNode;
}) {
  return (
    <EmptyState
      icon={<CloudOff aria-hidden />}
      title={title}
      action={
        retryHref ? (
          <ButtonLink href={retryHref} variant="secondary" size="sm" prefetch={false}>
            Try again
          </ButtonLink>
        ) : undefined
      }
    >
      {children ?? (
        <p>
          We couldn&apos;t reach our servers. Nothing you entered has been lost; please try again in
          a minute.
        </p>
      )}
      {requestId ? <p className="mt-2 text-xs text-gray-600">Reference: {requestId}</p> : null}
    </EmptyState>
  );
}
