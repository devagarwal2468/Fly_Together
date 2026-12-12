// @vitest-environment jsdom
import '@testing-library/jest-dom/vitest';
import { cleanup, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it } from 'vitest';
import { QuoteResponseAlert } from '@/components/groups/quote-response-alert';

afterEach(cleanup);

// F8d: groups answers 422 CONSENT_REQUIRED when the data-sharing consent was withdrawn. The
// person must understand why and where to fix it.
describe('<QuoteResponseAlert>', () => {
  it('explains CONSENT_REQUIRED and links to Profile and privacy', () => {
    render(
      <QuoteResponseAlert
        state={{
          status: 'error',
          reason: 'CONSENT_REQUIRED',
          message: 'You withdrew your consent to share booking details with the airline.',
        }}
      />,
    );
    const alert = screen.getByRole('alert');
    expect(alert).toHaveTextContent('Consent needed to share names with the airline');
    expect(alert).toHaveTextContent('You withdrew your consent');
    expect(screen.getByRole('link', { name: /profile and privacy/i })).toHaveAttribute(
      'href',
      '/dashboard/profile',
    );
  });

  it('shows other errors as before, without the profile link', () => {
    render(
      <QuoteResponseAlert state={{ status: 'error', message: 'The airline quote has expired' }} />,
    );
    expect(screen.getByRole('alert')).toHaveTextContent('The airline quote has expired');
    expect(screen.queryByRole('link')).toBeNull();
  });

  it('renders nothing when there is no error', () => {
    const { container } = render(<QuoteResponseAlert state={{ status: 'idle' }} />);
    expect(container).toBeEmptyDOMElement();
  });
});
