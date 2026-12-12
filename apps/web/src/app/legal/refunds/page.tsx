import type { Metadata } from 'next';
import Link from 'next/link';
import { LegalPage } from '@/components/content/legal-page';
import { Callout } from '@/components/content/prose';

export const metadata: Metadata = {
  title: 'Refunds & cancellations',
  description:
    'The intended refund and cancellation policy for FlyTogether group bookings. The MVP takes no payments.',
};

export default function RefundsPage() {
  return (
    <LegalPage
      eyebrow="Legal"
      title="Refunds & cancellations"
      lead="This MVP takes no payments, so nothing can be charged or refunded today. Below is the policy we intend to apply once payments exist."
      intro={
        <Callout title="Draft for legal review">
          <p>
            This intended policy has not been reviewed by a lawyer. It will be confirmed, and shown
            with every quote, before any payment is taken.
          </p>
        </Callout>
      }
      sections={[
        {
          id: 'before',
          title: 'Before you confirm a quote',
          body: (
            <ul>
              <li>
                Joining a group is free. You can leave at any time before you confirm, at no cost.
              </li>
              <li>You can decline an airline quote. Declining costs nothing.</li>
            </ul>
          ),
        },
        {
          id: 'pool-fails',
          title: 'If the group does not go ahead',
          body: (
            <p>
              If a group does not reach its minimum, no airline quotes, or the group is closed for
              any other reason before booking, nothing is charged. Once payments exist, anything
              already collected would be refunded in full to the original payment method.
            </p>
          ),
        },
        {
          id: 'after',
          title: 'After you confirm',
          body: (
            <>
              <p>
                After you confirm a quote, the airline’s group rules apply: deposit, balance due
                date, name deadline and cancellation charges. We show these terms with the quote,
                before you confirm, and do not change them afterwards.
              </p>
              <p>
                Any cancellation charge would be itemised, showing the airline’s charge and our
                service fee separately.
              </p>
            </>
          ),
        },
        {
          id: 'airline-cancels',
          title: 'If the airline cancels or changes a flight',
          body: (
            <p>
              Refunds and alternatives would follow the Directorate General of Civil Aviation’s
              Civil Aviation Requirements on passenger facilitation and refunds that apply to every
              booking in India.
            </p>
          ),
        },
        {
          id: 'mvp',
          title: 'In this MVP',
          body: (
            <p>
              Confirming a quote records your decision only (a “simulated commitment”). Cancelling a
              confirmed booking is handled from{' '}
              <Link href="/dashboard/bookings">your bookings</Link> where the flow allows it.
              Questions or complaints go to <Link href="/grievance">grievance redressal</Link>.
            </p>
          ),
        },
      ]}
    />
  );
}
