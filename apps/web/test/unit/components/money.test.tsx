// @vitest-environment jsdom
import '@testing-library/jest-dom/vitest';
import { cleanup, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it } from 'vitest';
import { Money } from '@/components/ui/money';

afterEach(cleanup);

describe('<Money>', () => {
  it('formats paise as rupees with Indian lakh grouping', () => {
    const { container } = render(<Money amount={12345650} />);
    expect(container.querySelector('[data-money]')).toHaveTextContent('₹1,23,456.5');
  });

  it('rounds estimates to whole rupees and always shows the Estimate badge', () => {
    const { container } = render(
      <Money amount={1234567} kind="estimate" basis="Lowest fare seen" observedAt="2026-12-01" />,
    );
    expect(container.querySelector('[data-money]')).toHaveTextContent('Estimated ₹12,346');
    expect(screen.getByRole('button', { name: /estimate/i })).toBeInTheDocument();
  });

  it('marks an airline quote with its validity', () => {
    render(<Money amount={980000} kind="quote" validUntil="2026-12-20T08:30:00.000Z" />);
    expect(screen.getByText(/Airline quote · valid till/)).toHaveTextContent('20 Dec');
    expect(screen.getByText(/Airline quote · valid till/)).toHaveTextContent('14:00 IST');
  });

  it('shows the per-unit label and can hide the badge inside labelled tables', () => {
    render(<Money amount={500000} kind="estimate" per="person" hideBadge />);
    expect(screen.getByText('/ person')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /estimate/i })).toBeNull();
  });

  it('prefixes a plus sign only when asked and the value is positive', () => {
    const { container, rerender } = render(<Money amount={19900} signed />);
    expect(container.querySelector('[data-money]')).toHaveTextContent('+₹199');
    rerender(<Money amount={-19900} signed />);
    expect(container.querySelector('[data-money]')).toHaveTextContent('-₹199');
  });
});
