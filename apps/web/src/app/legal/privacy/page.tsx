import type { Metadata } from 'next';
import Link from 'next/link';
import { LegalPage } from '@/components/content/legal-page';
import { Callout } from '@/components/content/prose';

export const metadata: Metadata = {
  title: 'Privacy policy',
  description:
    'What personal data the FlyTogether India MVP collects, why, who can see it, and how to withdraw consent or delete your account.',
};

export default function PrivacyPage() {
  return (
    <LegalPage
      eyebrow="Legal"
      title="Privacy policy"
      lead="Written with India’s Digital Personal Data Protection Act, 2023 in mind: we collect only what the group-booking flow needs, for stated purposes, and you can withdraw consent."
      intro={
        <Callout title="Draft for legal review">
          <p>
            This MVP policy will be reviewed before launch. Retention periods are to be finalised
            before launch.
          </p>
        </Callout>
      }
      sections={[
        {
          id: 'collect',
          title: 'What we collect',
          body: (
            <ul>
              <li>
                <strong>Account:</strong> your name, email, password (stored only as a one-way
                hash), mobile number and home city. A mobile number is needed, and confirmed with a
                one-time code sent by text message, before you start or join a group.
              </li>
              <li>
                <strong>Groups:</strong> the groups you start or join, seats, the most you would pay
                per seat, and a contact number for the group.
              </li>
              <li>
                <strong>Confirmation:</strong> each traveller’s full name as on government ID, only
                when you confirm an airline quote.
              </li>
              <li>
                <strong>Technical:</strong> request logs for security. Tokens, passwords and phone
                numbers are removed from logs.
              </li>
            </ul>
          ),
        },
        {
          id: 'purposes',
          title: 'Why we use it',
          body: (
            <ul>
              <li>To run your account and sign you in.</li>
              <li>
                To keep seats for real travellers: each account verifies one mobile number, so one
                person cannot hold seats through many throwaway accounts.
              </li>
              <li>
                To match you with travellers on your route and date and show you group progress.
              </li>
              <li>To request airline group quotes and record confirmations with names as on ID.</li>
              <li>To send in-app notifications about groups you belong to.</li>
            </ul>
          ),
        },
        {
          id: 'who-sees',
          title: 'Who can see your data',
          body: (
            <>
              <p>
                <strong>Other members</strong> of a group see only the number of seats held. If you
                choose “show my first name and initial”, they also see a name like “Priya S.”. They
                never see your phone, email or the traveller names you submit.
              </p>
              <p>
                <strong>Our operations team</strong> (admins) can see member contact numbers and
                passenger names for the groups they manage, because airlines need them. Admin pages
                show a privacy notice and admin actions are logged.
              </p>
              <p>
                <strong>Airlines</strong> would receive passenger names only for a group whose quote
                you confirmed. In this MVP nothing is sent to any airline.
              </p>
            </>
          ),
        },
        {
          id: 'consent',
          title: 'Consent and withdrawal',
          body: (
            <p>
              You give consent when you register (the checkbox is never pre-ticked). You can review
              and withdraw consents at any time from{' '}
              <Link href="/dashboard/profile">your profile</Link>. Withdrawing a consent stops the
              processing it covers; some features may stop working as a result. For example, after
              you withdraw consent to share booking details with the airline, you cannot confirm a
              quote and confirmations not yet booked are cancelled; names already submitted for a
              booked ticket stay with the airline. You can give the consent again from your profile.
            </p>
          ),
        },
        {
          id: 'delete',
          title: 'Deleting your account',
          body: (
            <p>
              You can delete your account from <Link href="/dashboard/profile">your profile</Link>{' '}
              after confirming your password. Some records may need to be kept for a period required
              by law; that retention period is to be finalised before launch.
            </p>
          ),
        },
        {
          id: 'security',
          title: 'Security',
          body: (
            <p>
              Passwords are hashed with argon2id. Sessions use secure, http-only cookies that page
              scripts cannot read. Access to admin features is checked on the server for every
              request.
            </p>
          ),
        },
        {
          id: 'rights',
          title: 'Your rights and complaints',
          body: (
            <p>
              You can ask to access or correct your data, or raise a privacy complaint, through{' '}
              <Link href="/grievance">grievance redressal</Link>. A grievance officer is to be
              appointed before launch.
            </p>
          ),
        },
      ]}
    />
  );
}
