import { afterEach, describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen } from '@testing-library/react';

const download = vi.hoisted(() => ({ fails: true }));

vi.mock('../../components/EmojiPickerModule', () => {
  if (download.fails) {
    throw new Error('Failed to fetch dynamically imported module');
  }
  return {
    default: ({ onEmojiClick }: { onEmojiClick?: (data: unknown) => void }) => (
      <button type="button" onClick={() => onEmojiClick?.({ emoji: '🦊' })}>
        Full picker
      </button>
    ),
  };
});

import {
  EmojiPickerLoader,
  failedModuleUrl,
  resetEmojiPicker,
} from '../../components/EmojiPickerLoader';

describe('EmojiPickerLoader', () => {
  afterEach(() => {
    download.fails = true;
    resetEmojiPicker();
  });

  it('offers common emoji when the picker cannot load, and tries again', async () => {
    const onEmojiClick = vi.fn();
    render(<EmojiPickerLoader onEmojiClick={onEmojiClick} />);

    expect(
      await screen.findByText("The full emoji list couldn't load.")
    ).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: '🔥' }));
    expect(onEmojiClick.mock.lastCall?.[0]).toEqual({ emoji: '🔥' });

    // The node is back: a second try loads the whole picker.
    download.fails = false;
    fireEvent.click(screen.getByRole('button', { name: 'Try again' }));
    fireEvent.click(await screen.findByRole('button', { name: 'Full picker' }));
    expect(onEmojiClick.mock.lastCall?.[0]).toEqual({ emoji: '🦊' });
  });

  it('reads which file failed, so a retry can ask for it afresh', () => {
    expect(
      failedModuleUrl(
        new TypeError(
          'Failed to fetch dynamically imported module: http://127.0.0.1:12391/render/APP/Torq/assets/EmojiPickerModule-Ab1.js?retry=5'
        )
      )
    ).toBe(
      'http://127.0.0.1:12391/render/APP/Torq/assets/EmojiPickerModule-Ab1.js'
    );
    expect(failedModuleUrl(new Error('offline'))).toBeNull();
    expect(
      failedModuleUrl(new Error('See https://vitest.dev/api/vi.html'))
    ).toBeNull();
  });
});
