import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, fireEvent, render, screen } from '@testing-library/react';
import { ThemeProvider, createTheme } from '@mui/material/styles';
import { SuperLikeDialog } from '../../components/superlikes/SuperLikeDialog';

const superLike = vi.hoisted(() => ({ send: vi.fn() }));

vi.mock('qapp-core', () => ({
  useGlobal: () => ({ auth: { name: 'bob', address: '' } }),
  showError: vi.fn(),
  showSuccess: vi.fn(),
}));

vi.mock('../../hooks/useSuperLikes', () => ({
  useSendSuperLike: () => ({ send: superLike.send, unfinishedByPost: {} }),
  usableUnfinished: () => undefined,
}));

vi.mock('../../components/QortalAvatar', () => ({ QortalAvatar: () => null }));

vi.mock('../../components/EmojiPickerLoader', () => ({
  EmojiPickerLoader: () => null,
  preloadEmojiPicker: () => {},
}));

const target = { postId: 'POST_0', author: 'dave', snippet: 'Hello' };

function dialog(open: boolean, onClose: () => void) {
  return (
    <ThemeProvider theme={createTheme()}>
      <SuperLikeDialog open={open} target={target} onClose={onClose} />
    </ThemeProvider>
  );
}

/** Hub shows the payment and never answers. */
function hubNeverAnswers() {
  superLike.send.mockImplementation(
    (_input: unknown, onStage?: (stage: string) => void) => {
      onStage?.('paying');
      return new Promise(() => {});
    }
  );
}

beforeEach(() => {
  vi.useFakeTimers();
});

afterEach(() => {
  vi.useRealTimers();
  superLike.send.mockReset();
});

describe('SuperLike dialog while Hub is asking', () => {
  it('stays open at first, then can be closed after 20 seconds', () => {
    hubNeverAnswers();
    const onClose = vi.fn();
    render(dialog(true, onClose));

    fireEvent.click(screen.getByTestId('superlike-send'));
    expect(screen.getByRole('button', { name: 'Cancel' })).toBeDisabled();
    expect(screen.getByRole('button', { name: 'Close' })).toBeDisabled();
    fireEvent.keyDown(screen.getByRole('dialog'), { key: 'Escape' });
    expect(onClose).not.toHaveBeenCalled();

    act(() => {
      vi.advanceTimersByTime(19_000);
    });
    expect(screen.getByRole('button', { name: 'Cancel' })).toBeDisabled();
    expect(screen.queryByText(/Still waiting for Hub/)).toBeNull();

    act(() => {
      vi.advanceTimersByTime(1_000);
    });
    expect(
      screen.getByText(
        'Still waiting for Hub. Closing this won’t cancel the request there.'
      )
    ).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Cancel' }));
    expect(onClose).toHaveBeenCalledTimes(1);
  });

  it('opens on the waiting SuperLike again, not a fresh one', () => {
    hubNeverAnswers();
    const onClose = vi.fn();
    const { rerender } = render(dialog(true, onClose));
    fireEvent.click(screen.getByTestId('superlike-send'));
    act(() => {
      vi.advanceTimersByTime(20_000);
    });
    fireEvent.click(screen.getByRole('button', { name: 'Cancel' }));

    rerender(dialog(false, onClose));
    rerender(dialog(true, onClose));

    const send = screen.getByTestId('superlike-send');
    expect(send).toHaveTextContent('Approve the payment in Hub…');
    expect(send).toBeDisabled();
    expect(screen.getByRole('button', { name: 'Cancel' })).toBeEnabled();
    expect(superLike.send).toHaveBeenCalledTimes(1);
  });
});
