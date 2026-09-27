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

describe('NewPostInput emoji', () => {
  it('opens the picker on the first press and leaves the field focused', () => {
    renderComposer();
    const editor = screen.getByTestId('new-post-composer');
    editor.focus();
    const emoji = screen.getByTitle('Add emoji');
    fireEvent.touchStart(emoji);
    fireEvent.pointerDown(emoji);
    expect(screen.getByRole('button', { name: 'Pick smile' })).toBeInTheDocument();
    expect(document.activeElement).toBe(editor);
  });

  it('inserts an emoji at the caret in a new post', () => {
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
    fireEvent.click(screen.getByRole('button', { name: 'Pick smile' }));

    expect(editor.textContent).toBe('Hello😀 world');
  });

  it('inserts an emoji at the caret in a reply', () => {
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
    fireEvent.click(screen.getByRole('button', { name: 'Pick smile' }));

    expect(editor.textContent).toBe('Reply 😀here');
  });
});
