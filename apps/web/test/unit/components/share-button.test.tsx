// @vitest-environment jsdom
import '@testing-library/jest-dom/vitest';
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { ShareButton } from '@/components/groups/share-button';

// navigator.share and navigator.clipboard exist only in secure contexts
// (HTTPS or localhost). Each test installs exactly the APIs it needs.
function setNavigator(apis: { share?: unknown; clipboard?: unknown }) {
  for (const key of ['share', 'clipboard'] as const) {
    Object.defineProperty(navigator, key, { value: apis[key], configurable: true });
  }
}

afterEach(() => {
  cleanup();
  setNavigator({});
});

const PATH = '/groups/00000000-0000-4000-8000-000000000001';
const URL_ = `${window.location.origin}${PATH}`;

async function click() {
  await act(async () => {
    fireEvent.click(screen.getByRole('button', { name: /invite family/i }));
  });
}

describe('<ShareButton>', () => {
  it('opens the phone share sheet with the group link', async () => {
    const share = vi.fn().mockResolvedValue(undefined);
    setNavigator({ share });
    render(<ShareButton title="Diwali in Patna" path={PATH} />);
    await click();
    expect(share).toHaveBeenCalledWith(expect.objectContaining({ url: URL_ }));
    expect(screen.queryByRole('textbox')).not.toBeInTheDocument();
  });

  it('does nothing more when the person closes the share sheet', async () => {
    const share = vi.fn().mockRejectedValue(new DOMException('cancelled', 'AbortError'));
    const writeText = vi.fn();
    setNavigator({ share, clipboard: { writeText } });
    render(<ShareButton title="Diwali in Patna" path={PATH} />);
    await click();
    expect(writeText).not.toHaveBeenCalled();
    expect(screen.queryByRole('textbox')).not.toBeInTheDocument();
  });

  it('copies the link when sharing is refused for another reason', async () => {
    const share = vi.fn().mockRejectedValue(new DOMException('no', 'NotAllowedError'));
    const writeText = vi.fn().mockResolvedValue(undefined);
    setNavigator({ share, clipboard: { writeText } });
    render(<ShareButton title="Diwali in Patna" path={PATH} />);
    await click();
    expect(writeText).toHaveBeenCalledWith(URL_);
    expect(screen.getByText('Link copied')).toBeInTheDocument();
  });

  it('shows the link to copy by hand when neither API exists (plain http)', async () => {
    setNavigator({});
    render(<ShareButton title="Diwali in Patna" path={PATH} />);
    await click();
    const field = screen.getByRole('textbox', { name: /copy this link/i });
    expect(field).toHaveValue(URL_);
    expect(field).toHaveAttribute('readonly');
  });

  it('shows the link when the clipboard write is blocked', async () => {
    const writeText = vi.fn().mockRejectedValue(new DOMException('no', 'NotAllowedError'));
    setNavigator({ clipboard: { writeText } });
    render(<ShareButton title="Diwali in Patna" path={PATH} />);
    await click();
    expect(screen.getByRole('textbox', { name: /copy this link/i })).toHaveValue(URL_);
    expect(screen.queryByText('Link copied')).not.toBeInTheDocument();
  });
});
