// @vitest-environment jsdom
import '@testing-library/jest-dom/vitest';
import { cleanup, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { useState } from 'react';
import { afterEach, beforeAll, describe, expect, it, vi } from 'vitest';
import { Button } from '@/components/ui/button';
import { Dialog, DialogClose } from '@/components/ui/dialog';
import { installNativeUiShims } from './native-ui-shims';

beforeAll(installNativeUiShims);
afterEach(cleanup);

function Harness({ onOpenChange }: { onOpenChange?: (open: boolean) => void }) {
  const [open, setOpen] = useState(false);
  return (
    <>
      <Dialog
        open={open}
        onOpenChange={(o) => {
          setOpen(o);
          onOpenChange?.(o);
        }}
        trigger={<Button>Leave group</Button>}
        title="Release your seats on DEL → PAT?"
        description="Other travellers will see one fewer member."
      >
        <DialogClose>
          <Button variant="secondary">Keep my seats</Button>
        </DialogClose>
        <Button onClick={() => setOpen(false)}>Yes, leave group</Button>
      </Dialog>
      <span data-testid="state">{open ? 'open' : 'closed'}</span>
    </>
  );
}

const dialogEl = () => document.querySelector('dialog')!;

describe('<Dialog>', () => {
  it('is a native <dialog> opened modally from its trigger', async () => {
    const user = userEvent.setup();
    render(<Harness />);
    const trigger = screen.getByRole('button', { name: 'Leave group' });
    expect(trigger).toHaveAttribute('aria-haspopup', 'dialog');
    expect(trigger).toHaveAttribute('aria-expanded', 'false');
    expect(dialogEl()).not.toHaveAttribute('open');

    await user.click(trigger);
    expect(dialogEl()).toHaveAttribute('open');
    expect(trigger).toHaveAttribute('aria-expanded', 'true');
    expect(trigger).toHaveAttribute('aria-controls', dialogEl().id);
  });

  it('is labelled by its title and described by its description', async () => {
    const user = userEvent.setup();
    render(<Harness />);
    await user.click(screen.getByRole('button', { name: 'Leave group' }));
    const dialog = screen.getByRole('dialog', { name: 'Release your seats on DEL → PAT?' });
    expect(dialog).toHaveAccessibleDescription('Other travellers will see one fewer member.');
    expect(screen.getByRole('button', { name: 'Close' })).toBeInTheDocument();
  });

  it('Escape closes it, reports the change and returns focus to the trigger', async () => {
    const user = userEvent.setup();
    const onOpenChange = vi.fn();
    render(<Harness onOpenChange={onOpenChange} />);
    const trigger = screen.getByRole('button', { name: 'Leave group' });
    await user.click(trigger);
    expect(dialogEl()).toContainElement(document.activeElement as HTMLElement);

    await user.keyboard('{Escape}');
    expect(dialogEl()).not.toHaveAttribute('open');
    expect(screen.getByTestId('state')).toHaveTextContent('closed');
    expect(onOpenChange).toHaveBeenLastCalledWith(false);
    expect(trigger).toHaveFocus();
  });

  it('DialogClose and the × button close it and return focus to the trigger', async () => {
    const user = userEvent.setup();
    render(<Harness />);
    const trigger = screen.getByRole('button', { name: 'Leave group' });

    await user.click(trigger);
    await user.click(screen.getByRole('button', { name: 'Keep my seats' }));
    expect(dialogEl()).not.toHaveAttribute('open');
    expect(trigger).toHaveFocus();

    await user.click(trigger);
    await user.click(screen.getByRole('button', { name: 'Close' }));
    expect(dialogEl()).not.toHaveAttribute('open');
    expect(trigger).toHaveFocus();
  });

  it('closes when the parent sets open=false and reports the change only once', async () => {
    const user = userEvent.setup();
    const onOpenChange = vi.fn();
    render(<Harness onOpenChange={onOpenChange} />);
    const trigger = screen.getByRole('button', { name: 'Leave group' });
    await user.click(trigger);
    onOpenChange.mockClear();

    await user.click(screen.getByRole('button', { name: 'Yes, leave group' }));
    expect(dialogEl()).not.toHaveAttribute('open');
    expect(onOpenChange).not.toHaveBeenCalled();
    expect(trigger).toHaveFocus();
  });

  it('renders its content only while open', async () => {
    const user = userEvent.setup();
    render(<Harness />);
    expect(screen.queryByText('Keep my seats')).toBeNull();
    await user.click(screen.getByRole('button', { name: 'Leave group' }));
    expect(screen.getByText('Keep my seats')).toBeInTheDocument();
  });
});
