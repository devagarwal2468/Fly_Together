import Link from 'next/link';
import type { ActionState } from '@/lib/actions/state';
import { Alert } from '@/components/ui/alert';

/**
 * The error shown above the quote response form. CONSENT_REQUIRED (422 from groups, F8d) gets
 * its own explanation and a link to where the consent can be given again.
 */
export function QuoteResponseAlert({ state }: { state: ActionState }) {
  if (state.status !== 'error' || !state.message) return null;
  if (state.reason === 'CONSENT_REQUIRED') {
    return (
      <Alert tone="warning" role="alert" title="Consent needed to share names with the airline">
        <p>{state.message}</p>
        <p className="mt-2">
          <Link
            href="/dashboard/profile"
            className="font-medium text-navy-700 underline underline-offset-2"
          >
            Open Profile and privacy
          </Link>
        </p>
      </Alert>
    );
  }
  return (
    <Alert tone="danger" role="alert">
      {state.message}
    </Alert>
  );
}
