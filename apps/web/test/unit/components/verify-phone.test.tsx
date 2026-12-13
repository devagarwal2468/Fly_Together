// @vitest-environment jsdom
import '@testing-library/jest-dom/vitest';
import { act, cleanup, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { PhoneCodeForm, PhoneNumberForm } from '@/components/phone/verify-phone';

vi.mock('@/lib/actions/phone', () => ({
  requestPhoneCodeAction: vi.fn(),
  confirmPhoneCodeAction: vi.fn(),
  resendPhoneCodeAction: vi.fn(),
}));

beforeEach(() => {
  vi.useFakeTimers({ toFake: ['Date', 'setInterval', 'clearInterval'] });
  vi.setSystemTime(new Date('2026-12-12T10:00:00.000Z'));
});
afterEach(() => {
  cleanup();
  vi.useRealTimers();
});

describe('<PhoneNumberForm>', () => {
  it('asks for an Indian mobile number with a label and a fixed +91 prefix', () => {
    render(<PhoneNumberForm next="/groups/g1#join" />);
    const input = screen.getByLabelText('Mobile number');
    expect(input).toHaveAttribute('type', 'tel');
    expect(input).toHaveAttribute('name', 'phone');
    expect(input).toHaveAttribute('autocomplete', 'tel-national');
    expect(screen.getByText('+91')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Send code' })).toBeEnabled();
    const next = document.querySelector('input[name="next"]');
    expect(next).toHaveValue('/groups/g1#join');
  });
});

describe('<PhoneCodeForm>', () => {
  const props = {
    next: '/dashboard',
    maskedPhone: '+91 98xxxxxx10',
    expiresAt: '2026-12-12T10:10:00.000Z',
    resendAvailableAt: '2026-12-12T10:00:42.000Z',
  };

  it('shows only the masked number and a one-time-code input', () => {
    render(<PhoneCodeForm {...props} />);
    expect(screen.getByText('+91 98xxxxxx10')).toBeInTheDocument();
    expect(document.body.textContent).not.toMatch(/9876543210/);
    const code = screen.getByLabelText('6-digit code');
    expect(code).toHaveAttribute('autocomplete', 'one-time-code');
    expect(code).toHaveAttribute('inputmode', 'numeric');
    expect(code).toHaveAttribute('maxlength', '6');
    expect(screen.getByRole('button', { name: 'Verify' })).toBeEnabled();
    expect(screen.getByText(/15:40 IST/)).toBeInTheDocument(); // expiry, in IST
  });

  it('shows no code on a real deployment', () => {
    render(<PhoneCodeForm {...props} />);
    expect(screen.queryByText(/Demo site/)).not.toBeInTheDocument();
  });

  it('shows the code on a public demo deployment, where no SMS is sent', () => {
    render(<PhoneCodeForm {...props} demoCode="482913" />);
    expect(screen.getByText('Demo site: no text message is sent')).toBeInTheDocument();
    expect(screen.getByText('482913')).toBeInTheDocument();
  });

  it('counts down real seconds before a resend is allowed, then announces it', () => {
    render(<PhoneCodeForm {...props} />);
    const resend = screen.getByRole('button', { name: /Resend code/ });
    expect(resend).toBeDisabled();
    expect(resend).toHaveTextContent('Resend code in 42 s');
    act(() => {
      vi.advanceTimersByTime(30_000);
    });
    expect(resend).toHaveTextContent('Resend code in 12 s');
    act(() => {
      vi.advanceTimersByTime(13_000);
    });
    expect(resend).toBeEnabled();
    expect(resend).toHaveTextContent(/^Resend code$/);
    const live = screen.getByText('You can ask for a new code now.');
    expect(live.closest('[aria-live]')).toHaveAttribute('aria-live', 'polite');
  });

  it('offers to use a different number, returning to the same place', () => {
    render(<PhoneCodeForm {...props} next="/groups/g1#join" />);
    expect(screen.getByRole('link', { name: 'Use a different number' })).toHaveAttribute(
      'href',
      '/verify-phone?next=%2Fgroups%2Fg1%23join&change=1',
    );
  });
});
