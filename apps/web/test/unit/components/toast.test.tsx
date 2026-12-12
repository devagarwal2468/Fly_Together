// @vitest-environment jsdom
import '@testing-library/jest-dom/vitest';
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { ToastProvider, useToast } from '@/components/ui/toast';

afterEach(() => {
  cleanup();
  vi.useRealTimers();
});
beforeEach(() => vi.useFakeTimers());

function Pusher() {
  const toast = useToast();
  return (
    <>
      <button
        onClick={() =>
          toast({ tone: 'success', title: 'Seats released', description: 'See you again.' })
        }
      >
        ok
      </button>
      <button onClick={() => toast({ tone: 'error', title: 'Could not join' })}>fail</button>
    </>
  );
}

const setup = () =>
  render(
    <ToastProvider>
      <Pusher />
    </ToastProvider>,
  );

describe('<ToastProvider>', () => {
  it('shows a toast with its text and a Dismiss button', () => {
    setup();
    fireEvent.click(screen.getByText('ok'));
    const list = screen.getByRole('list', { name: 'Notifications' });
    expect(list).toHaveTextContent('Seats released');
    expect(list).toHaveTextContent('See you again.');
    expect(screen.getByRole('button', { name: 'Dismiss' })).toBeInTheDocument();
  });

  it('announces success politely and errors assertively', () => {
    setup();
    fireEvent.click(screen.getByText('ok'));
    expect(screen.getByRole('status')).toHaveTextContent('Seats released. See you again.');
    fireEvent.click(screen.getByText('fail'));
    expect(screen.getByRole('alert')).toHaveTextContent('Could not join');
  });

  it('dismisses success after 5 s but keeps errors until closed', () => {
    setup();
    fireEvent.click(screen.getByText('ok'));
    fireEvent.click(screen.getByText('fail'));
    act(() => vi.advanceTimersByTime(5100));
    const list = screen.getByRole('list', { name: 'Notifications' });
    expect(list).not.toHaveTextContent('Seats released');
    expect(list).toHaveTextContent('Could not join');
    fireEvent.click(screen.getByRole('button', { name: 'Dismiss' }));
    expect(screen.queryByText('Could not join', { selector: 'li *' })).toBeNull();
  });

  it('pauses the timer while hovered', () => {
    setup();
    fireEvent.click(screen.getByText('ok'));
    const item = screen.getByRole('listitem');
    act(() => vi.advanceTimersByTime(3000));
    fireEvent.pointerEnter(item);
    act(() => vi.advanceTimersByTime(10_000));
    expect(screen.getByRole('listitem')).toHaveTextContent('Seats released');
    fireEvent.pointerLeave(item);
    act(() => vi.advanceTimersByTime(2100));
    expect(screen.queryByRole('listitem')).toBeNull();
  });

  it('stacks at most three', () => {
    setup();
    for (let i = 0; i < 5; i++) fireEvent.click(screen.getByText('fail'));
    expect(screen.getAllByRole('listitem')).toHaveLength(3);
  });

  it('F8 moves focus to the notifications list', () => {
    setup();
    fireEvent.click(screen.getByText('fail'));
    fireEvent.keyDown(document, { key: 'F8' });
    expect(screen.getByRole('list', { name: 'Notifications' })).toHaveFocus();
  });
});
