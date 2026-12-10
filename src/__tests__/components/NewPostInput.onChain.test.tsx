import { afterEach, describe, it, expect, vi } from 'vitest';
import { fireEvent, render, screen } from '@testing-library/react';
import { ThemeProvider, createTheme } from '@mui/material/styles';
import type { ComponentProps } from 'react';

vi.mock('qapp-core', () => ({
  showError: vi.fn(),
  showSuccess: vi.fn(),
  useGlobal: () => ({ auth: { name: 'alice', address: 'QAlice' } }),
}));

vi.mock('../../hooks/useMediaInfo', () => ({
  useMediaInfo: () => ({ isHEVC: () => false }),
}));

vi.mock('../../hooks/useVideoMetadata', () => ({
  useVideoMetadata: () => ({ videosWithMetadata: [], isLoading: false }),
}));

import { NewPostInput } from '../../components/NewPostInput';
import { createTestStore, jotaiWrapper } from '../../test/jotaiTestHelpers';

/** Room for words in a post by alice: 239 bytes less its 52 of JSON. */
const POST_ROOM = 187;
/** A reply to bob's post also names it: 118 bytes more. */
const REPLY_ROOM = 69;
const PARENT_ID = `${'a'.repeat(14)}-${'b'.repeat(6)}-${'c'.repeat(14)}-${'d'.repeat(15)}-v1`;

function renderComposer(
  props: Partial<ComponentProps<typeof NewPostInput>> = {}
) {
  const Wrapper = jotaiWrapper(createTestStore());
  return render(
    <Wrapper>
      <ThemeProvider theme={createTheme()}>
        <NewPostInput userName="alice" onPost={vi.fn()} {...props} />
      </ThemeProvider>
    </Wrapper>
  );
}

function write(text: string) {
  const editor = screen.getByTestId('new-post-composer');
  editor.textContent = text;
  fireEvent.input(editor);
  return editor;
}

const isLarge = () =>
  screen.getByTestId('new-post-composer').getAttribute('data-on-chain') ===
  'true';

describe('NewPostInput words on the chain', () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('shows words larger while they fit and eases back once they do not', () => {
    renderComposer();
    expect(isLarge()).toBe(false);

    write('Hello Qortal');
    expect(isLarge()).toBe(true);

    write('a'.repeat(POST_ROOM + 1));
    expect(isLarge()).toBe(false);

    // Deleting a letter brings it back.
    write('a'.repeat(POST_ROOM));
    expect(isLarge()).toBe(true);

    write('');
    expect(isLarge()).toBe(false);
  });

  it('has a larger font, eased, only while the words fit', () => {
    renderComposer();
    const editor = write('Hello Qortal');
    expect(window.getComputedStyle(editor).fontSize).toBe('25px');
    expect(window.getComputedStyle(editor).transition).toContain('150ms');

    write('a'.repeat(POST_ROOM + 1));
    expect(window.getComputedStyle(editor).fontSize).toBe('20px');
  });

  it('counts bytes: an emoji takes four', () => {
    renderComposer();
    write('😀'.repeat(46));
    expect(isLarge()).toBe(true);
    write('😀'.repeat(47));
    expect(isLarge()).toBe(false);
  });

  it('counts formatting, which the post carries as HTML too', () => {
    renderComposer();
    const editor = write('a'.repeat(120));
    expect(isLarge()).toBe(true);

    // What the browser does for Bold: the words stay, the HTML grows.
    vi.spyOn(document, 'execCommand').mockImplementation((command) => {
      if (command === 'bold') {
        editor.innerHTML = `<b>${editor.textContent}</b>`;
      }
      return true;
    });
    fireEvent.click(screen.getByLabelText('Text formatting'));
    fireEvent.click(screen.getByLabelText('Bold'));
    expect(editor.innerHTML).toBe(`<b>${'a'.repeat(120)}</b>`);
    expect(isLarge()).toBe(false);
  });

  it('says once on this device where longer posts go', () => {
    const { unmount } = renderComposer();
    write('Short');
    expect(screen.queryByTestId('composer-chain-tip')).toBeNull();

    write('a'.repeat(POST_ROOM + 1));
    expect(screen.getByTestId('composer-chain-tip')).toHaveTextContent(
      'Longer posts are saved to QDN instead of the chain.'
    );
    expect(localStorage.getItem('torq-chain-text-tip')).toBe('seen');

    // It stays while the post is written, and goes with the words.
    write('Short again');
    expect(screen.getByTestId('composer-chain-tip')).toBeInTheDocument();
    write('');
    expect(screen.queryByTestId('composer-chain-tip')).toBeNull();

    write('Short');
    write('a'.repeat(POST_ROOM + 1));
    expect(screen.queryByTestId('composer-chain-tip')).toBeNull();

    unmount();
    renderComposer();
    write('Short');
    write('a'.repeat(POST_ROOM + 1));
    expect(screen.queryByTestId('composer-chain-tip')).toBeNull();
  });

  it('never shows the tip for words that never fit', () => {
    renderComposer();
    write('a'.repeat(POST_ROOM + 50));
    expect(isLarge()).toBe(false);
    expect(screen.queryByTestId('composer-chain-tip')).toBeNull();
  });

  it('keeps the normal size with a poll, and no tip for it', () => {
    renderComposer();
    write('Coffee or tea?');
    expect(isLarge()).toBe(true);

    fireEvent.click(screen.getByTitle('Add poll'));
    expect(isLarge()).toBe(false);
    expect(screen.queryByTestId('composer-chain-tip')).toBeNull();
  });

  it('keeps a reply normal size when it does not know the post it answers', () => {
    renderComposer({ isReplying: true });
    write('Thanks!');
    expect(isLarge()).toBe(false);
  });

  it('gives a reply less room, as its body names the post it answers', () => {
    renderComposer({
      isReplying: true,
      replyTo: { name: 'bob', identifier: PARENT_ID },
    });
    write('a'.repeat(REPLY_ROOM));
    expect(isLarge()).toBe(true);
    write('a'.repeat(REPLY_ROOM + 1));
    expect(isLarge()).toBe(false);
  });

  it('keeps an edit and a group reply normal size', () => {
    const { unmount } = renderComposer({ isEditing: true });
    write('Fixed a typo');
    expect(isLarge()).toBe(false);
    unmount();

    renderComposer({
      isReplying: true,
      replyingToGroupId: 7,
      replyTo: { name: 'bob', identifier: PARENT_ID },
    });
    write('Thanks!');
    expect(isLarge()).toBe(false);
  });
});
