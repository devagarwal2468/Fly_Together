// @vitest-environment jsdom
import '@testing-library/jest-dom/vitest';
import { cleanup, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it } from 'vitest';
import { Wordmark } from '@/components/brand/wordmark';

afterEach(cleanup);

describe('<Wordmark>', () => {
  it('takes its accessible name from the visible text (WCAG 2.5.3 label in name)', () => {
    render(<Wordmark />);
    const link = screen.getByRole('link');
    expect(link).not.toHaveAttribute('aria-label');
    expect(link).toHaveAccessibleName(/^FlyTogether India,?\s*home$/);
    expect(link.textContent).toContain('FlyTogether India');
  });
});
