import { describe, it, expect, vi } from 'vitest';
import { fireEvent, render, screen } from '@testing-library/react';
import { ThemeProvider, createTheme } from '@mui/material/styles';

vi.mock('qapp-core', () => ({
  showError: vi.fn(),
  showSuccess: vi.fn(),
}));

vi.mock('../../hooks/useMediaInfo', () => ({
  useMediaInfo: () => ({ isHEVC: () => false }),
}));

vi.mock('../../hooks/useVideoMetadata', () => ({
  useVideoMetadata: () => ({ videosWithMetadata: [], isLoading: false }),
}));

vi.mock('emoji-picker-react', () => ({
  EmojiStyle: { NATIVE: 'native' },
  Theme: { DARK: 'dark', LIGHT: 'light' },
  default: ({
    onEmojiClick,
  }: {
    onEmojiClick: (data: { emoji: string }) => void;
  }) => (
    <button type="button" onClick={() => onEmojiClick({ emoji: '😀' })}>
      Pick smile
    </button>
  ),
}));

import { NewPostInput } from '../../components/NewPostInput';
import { createTestStore, jotaiWrapper } from '../../test/jotaiTestHelpers';

function renderComposer(isReplying = false) {
  const Wrapper = jotaiWrapper(createTestStore());
  return render(
    <Wrapper>
      <ThemeProvider theme={createTheme()}>
        <NewPostInput userName="alice" isReplying={isReplying} />
      </ThemeProvider>
    </Wrapper>
  );
}

function placeCaret(editor: HTMLElement, offset: number) {
  const text = editor.firstChild;
  if (!text) throw new Error('editor has no text');
  const range = document.createRange();
  range.setStart(text, offset);
  range.collapse(true);
  const selection = window.getSelection();
  selection?.removeAllRanges();
  selection?.addRange(range);
  document.dispatchEvent(new Event('selectionchange'));
}

/** The picker is loaded lazily; a busy test run needs longer than 1 s. */
function findSmile() {
  return screen.findByRole('button', { name: 'Pick smile' }, { timeout: 5000 });
}

describe('NewPostInput emoji', () => {
  it('opens the picker on the first press and leaves the field focused', async () => {
    renderComposer();
    const editor = screen.getByTestId('new-post-composer');
    editor.focus();
    const emoji = screen.getByTitle('Add emoji');
    fireEvent.touchStart(emoji);
    fireEvent.pointerDown(emoji);
    expect(await findSmile()).toBeInTheDocument();
    expect(document.activeElement).toBe(editor);
  });

  it('inserts an emoji at the caret in a new post', async () => {
    renderComposer();
    const editor = screen.getByTestId('new-post-composer');
    editor.focus();
    editor.textContent = 'Hello world';
    fireEvent.input(editor);
    placeCaret(editor, 5);

    fireEvent.pointerDown(screen.getByTitle('Add emoji'));
    editor.blur();
    const selection = window.getSelection();
    selection?.removeAllRanges();
    const start = document.createRange();
    start.setStart(editor, 0);
    start.collapse(true);
    selection?.addRange(start);

    fireEvent.click(screen.getByTitle('Add emoji'));
    fireEvent.click(await findSmile());

    expect(editor.textContent).toBe('Hello😀 world');
  });

  it('inserts an emoji at the caret in a reply', async () => {
    renderComposer(true);
    const editor = screen.getByTestId('new-post-composer');
    editor.focus();
    editor.textContent = 'Reply here';
    fireEvent.input(editor);
    placeCaret(editor, 6);

    fireEvent.pointerDown(screen.getByTitle('Add emoji'));
    editor.blur();
    window.getSelection()?.removeAllRanges();

    fireEvent.click(screen.getByTitle('Add emoji'));
    fireEvent.click(await findSmile());

    expect(editor.textContent).toBe('Reply 😀here');
  });

  it('inserts an emoji under a card embed where the caret was', async () => {
    renderComposer();
    const editor = screen.getByTestId('new-post-composer');
    editor.focus();
    editor.textContent =
      'Above the card\n\nqortal://APP/Q-Tube/channel/Alice/videos\n\nUnder card';
    fireEvent.input(editor);
    const below = await screen.findByTestId('composer-text-after-embed');

    below.focus();
    fireEvent.focus(below);
    placeCaret(below, 5);

    fireEvent.pointerDown(screen.getByTitle('Add emoji'));
    below.blur();
    window.getSelection()?.removeAllRanges();

    fireEvent.click(screen.getByTitle('Add emoji'));
    fireEvent.click(await findSmile());

    // It used to land in the field above the card.
    expect(below.textContent).toBe('Under😀 card');
    expect(editor.textContent).not.toContain('😀');
  });
});
