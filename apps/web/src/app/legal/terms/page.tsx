import type { Metadata } from 'next';
import Link from 'next/link';
import { LegalPage } from '@/components/content/legal-page';
import { Callout } from '@/components/content/prose';

export const metadata: Metadata = {
  title: 'Terms of use',
  description:
    'Terms for using the FlyTogether India MVP demo: what the service does, what it does not do, and your responsibilities.',
};

export default function TermsPage() {
  return (
    <LegalPage
      eyebrow="Legal"
      title="Terms of use"
      lead="Plain-language terms for this prototype. They will be replaced by reviewed terms before any real booking or payment is possible."
      intro={
        <Callout title="Draft for legal review">
          <p>
            FlyTogether India is a student MVP built for a university incubator demo. It is not a
            registered travel agency, takes no payments and issues no tickets.
          </p>
        </Callout>
      }
      sections={[
        {
          id: 'service',
          title: 'What the service does',
          body: (
            <>
              <p>
                FlyTogether lets travellers who fly the same route on the same date form a group.
                When a group reaches its minimum size, our team may ask airlines for a group fare
                and enter the airline’s offer so members can review it.
              </p>
              <p>
                In this MVP, “booking confirmed” means a commitment is recorded in our system. No
                money moves and no airline ticket or PNR is created.
              </p>
            </>
          ),
        },
        {
          id: 'not-promised',
          title: 'What we do not promise',
          body: (
            <ul>
              <li>That a group will reach its minimum size.</li>
              <li>
                That any airline will quote, or that a quote will be lower than individual fares.
              </li>
              <li>
                That an estimate shown before a quote matches the final fare. Estimates are labelled
                as such.
              </li>
              <li>Any partnership with an airline. We have none.</li>
            </ul>
          ),
        },
        {
          id: 'account',
          title: 'Your account',
          body: (
            <>
              <p>
                You must be 18 or older to create an account. Keep your password private; you are
                responsible for activity on your account. Use a password of at least 15 characters.
              </p>
              <p>
                You can update your profile, withdraw consents or delete your account at any time
                from <Link href="/dashboard/profile">your profile</Link>.
              </p>
            </>
          ),
        },
        {
          id: 'names',
          title: 'Traveller names and details',
          body: (
            <p>
              When you confirm seats, you must enter each traveller’s full name exactly as on their
              government photo ID and confirm it yourself. Airlines generally do not allow name
              changes after names are submitted. You must have each traveller’s permission to share
              their name.
            </p>
          ),
        },
        {
          id: 'conduct',
          title: 'Fair use',
          body: (
            <ul>
              <li>Join only groups you genuinely intend to travel with, for the seats you need.</li>
              <li>Do not create duplicate or fake groups, or try to inflate demand.</li>
              <li>Do not attempt to access other people’s data or interfere with the service.</li>
            </ul>
          ),
        },
        {
          id: 'refunds',
          title: 'Cancellations and refunds',
          body: (
            <p>
              See the <Link href="/legal/refunds">refunds and cancellations policy</Link>. In this
              MVP nothing is charged, so there is nothing to refund.
            </p>
          ),
        },
        {
          id: 'changes',
          title: 'Changes and contact',
          body: (
            <p>
              We will not change the terms of a group you have joined after you join it. If these
              general terms change, the date at the top of this page changes too. For complaints,
              see <Link href="/grievance">grievance redressal</Link>.
            </p>
          ),
        },
      ]}
    />
  );
}
