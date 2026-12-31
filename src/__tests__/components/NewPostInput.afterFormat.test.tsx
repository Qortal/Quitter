import { afterEach, describe, it, expect, vi } from 'vitest';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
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

import { EMBED_DISMISS_NOTE } from '../../components/EmbedDismissButton';
import { NewPostInput } from '../../components/NewPostInput';
import { createTestStore, jotaiWrapper } from '../../test/jotaiTestHelpers';

const LINK = 'qortal://APP/Q-Tube/channel/Dane%20Wigington/videos';

type Props = Partial<Parameters<typeof NewPostInput>[0]>;

function renderComposer(onPost = vi.fn(), props: Props = {}) {
  const Wrapper = jotaiWrapper(createTestStore());
  return render(
    <Wrapper>
      <ThemeProvider theme={createTheme()}>
        <NewPostInput userName="bob" onPost={onPost} {...props} />
      </ThemeProvider>
    </Wrapper>
  );
}

/** Type a post with a card embed so the "write under the card" field mounts. */
async function composeAroundCard() {
  const editor = screen.getByTestId('new-post-composer');
  editor.textContent = `Above the card\n\n${LINK}\n\nUnder the card`;
  fireEvent.input(editor);
  const below = await screen.findByTestId('composer-text-after-embed');
  return { editor, below };
}

describe('NewPostInput formatting under a card embed', () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('publishes formatting written under the card as richTextAfter', async () => {
    const onPost = vi.fn().mockResolvedValue(undefined);
    renderComposer(onPost);
    const { below } = await composeAroundCard();

    below.innerHTML = 'Under the <i>card</i>';
    fireEvent.input(below);
    fireEvent.click(screen.getByRole('button', { name: 'Post' }));

    await waitFor(() => {
      expect(onPost).toHaveBeenCalledWith(
        expect.objectContaining({
          // Quitter still gets readable text in the original order.
          text: `Above the card\n\n${LINK}\n\nUnder the card`,
          richTextAfter: 'Under the <i>card</i>',
        })
      );
    });
  });

  it('leaves richTextAfter off when nothing under the card is formatted', async () => {
    const onPost = vi.fn().mockResolvedValue(undefined);
    renderComposer(onPost);
    await composeAroundCard();

    fireEvent.click(screen.getByRole('button', { name: 'Post' }));

    await waitFor(() => expect(onPost).toHaveBeenCalled());
    expect(onPost.mock.calls[0][0].richTextAfter).toBeUndefined();
  });

  function spyOnCommandFocus() {
    const seen: { focused: Element | null } = { focused: null };
    vi.spyOn(document, 'execCommand').mockImplementation(() => {
      seen.focused = document.activeElement;
      return true;
    });
    return seen;
  }

  it('runs the toolbar command in the field that holds the caret', async () => {
    renderComposer();
    const { editor, below } = await composeAroundCard();
    fireEvent.click(screen.getByLabelText('Text formatting'));
    const seen = spyOnCommandFocus();

    // The toolbar keeps focus on mousedown, so the field stays focused.
    below.focus();
    fireEvent.focus(below);
    fireEvent.click(screen.getByLabelText('Italic'));

    expect(document.execCommand).toHaveBeenCalledWith('italic', false);
    // It used to pull focus back to the lead editor, so italic landed above
    // the card instead of on the selected words.
    expect(seen.focused).toBe(below);
    expect(seen.focused).not.toBe(editor);
  });

  it('returns to the field under the card when focus was lost first', async () => {
    renderComposer();
    const { editor, below } = await composeAroundCard();
    fireEvent.click(screen.getByLabelText('Text formatting'));
    const seen = spyOnCommandFocus();

    below.focus();
    fireEvent.focus(below);
    // On touch devices the tap can blur the field before the click lands.
    below.blur();
    fireEvent.click(screen.getByLabelText('Italic'));

    expect(seen.focused).toBe(below);
    expect(seen.focused).not.toBe(editor);
  });

  it('keeps formatting and new text when a second card lands above it', async () => {
    const onPost = vi.fn().mockResolvedValue(undefined);
    renderComposer(onPost);
    const { editor, below } = await composeAroundCard();

    below.innerHTML = 'Under the <b>card</b>';
    fireEvent.input(below);

    // Back in the lead editor, paste another card link with text after it.
    // That trailing text goes under the new card, and what was under the
    // first card stays under it.
    const second = 'qortal://APP/Q-Tube/channel/Alice/videos';
    editor.textContent = `Above the card\n\n${second}\n\nMore below`;
    fireEvent.input(editor);

    await waitFor(() => {
      expect(below.textContent).toContain('More below');
    });
    // Rewriting the field from plain text used to strip this.
    expect(
      screen.getByTestId('composer-text-between-cards').innerHTML
    ).toContain('<b>card</b>');

    fireEvent.click(screen.getByRole('button', { name: 'Post' }));
    await waitFor(() => expect(onPost).toHaveBeenCalled());
    const content = onPost.mock.calls[0][0];
    // Nothing the author wrote is lost on publish.
    expect(content.text).toContain('More below');
    expect(content.text).toContain('Under the card');
    expect(content.richTextAfter).toContain('<b>card</b>');
    expect(content.richTextAfter).toContain('More below');
  });

  /** Put the caret at the end of a field, the way a click would. */
  function placeCaretAtEnd(field: HTMLElement) {
    field.focus();
    fireEvent.focus(field);
    const range = document.createRange();
    range.selectNodeContents(field);
    range.collapse(false);
    const selection = window.getSelection()!;
    selection.removeAllRanges();
    selection.addRange(range);
  }

  function clipboard(data: Record<string, string>, items: unknown[] = []) {
    return {
      clipboardData: {
        items,
        getData: (type: string) => data[type] || '',
      },
    };
  }

  it('keeps markdown formatting pasted under the card', async () => {
    const onPost = vi.fn().mockResolvedValue(undefined);
    renderComposer(onPost);
    const { below } = await composeAroundCard();
    placeCaretAtEnd(below);

    fireEvent.paste(below, clipboard({ 'text/plain': ' **bold** move' }));

    // Used to insert text/plain only, so the asterisks were lost as well.
    expect(below.querySelector('b')?.textContent).toBe('bold');
    fireEvent.click(screen.getByRole('button', { name: 'Post' }));
    await waitFor(() => expect(onPost).toHaveBeenCalled());
    expect(onPost.mock.calls[0][0].richTextAfter).toContain('<b>bold</b>');
  });

  it('keeps HTML formatting pasted under the card', async () => {
    renderComposer();
    const { below } = await composeAroundCard();
    placeCaretAtEnd(below);

    fireEvent.paste(
      below,
      clipboard({
        'text/plain': 'soft words',
        'text/html': '<p><i>soft</i> words</p>',
      })
    );

    expect(below.querySelector('i')?.textContent).toBe('soft');
  });

  it('still turns a link pasted under the card into a card', async () => {
    renderComposer();
    const { below } = await composeAroundCard();
    placeCaretAtEnd(below);
    const second = 'qortal://APP/Q-Tube/channel/Alice/videos';

    fireEvent.paste(below, clipboard({ 'text/plain': ` ${second}` }));

    await waitFor(() => {
      expect(below.textContent).not.toContain(second);
    });
    // The new card goes below the text, and this field moves on under it.
    const between = await screen.findByTestId('composer-text-between-cards');
    expect(between.textContent).toContain('Under the card');
    expect(below.textContent).toBe('');
  });

  it('attaches an image pasted under the card', async () => {
    vi.spyOn(URL, 'createObjectURL').mockReturnValue('blob:pasted');
    renderComposer();
    const { below } = await composeAroundCard();
    placeCaretAtEnd(below);
    const photo = new File([new Uint8Array([1])], 'photo.png', {
      type: 'image/png',
    });

    fireEvent.paste(
      below,
      clipboard({}, [{ type: 'image/png', getAsFile: () => photo }])
    );

    // Used to be dropped: the field only ever read text/plain.
    await waitFor(() => {
      expect(document.querySelector('img[src="blob:pasted"]')).not.toBeNull();
    });
    expect(below.textContent).toBe('Under the card');
  });

  it('does not flatten the field when another card is dismissed', async () => {
    renderComposer();
    const { below } = await composeAroundCard();
    placeCaretAtEnd(below);
    const second = 'qortal://APP/Q-Tube/channel/Alice/videos';

    // A formatted line with a link in the middle. The link becomes a second
    // card; the field keeps its HTML while state is re-joined around the gap,
    // so the field's text and state no longer match exactly.
    fireEvent.paste(
      below,
      clipboard({ 'text/plain': ` **bold** ${second} more` })
    );
    await waitFor(() => expect(below.textContent).not.toContain(second));
    const dismiss = () =>
      screen.getAllByRole('button', { name: EMBED_DISMISS_NOTE });
    expect(dismiss()).toHaveLength(2);

    // Pressing "keep as link" on a card takes focus off the field.
    below.blur();
    fireEvent.click(dismiss()[0]);

    await waitFor(() => expect(dismiss()).toHaveLength(1));
    // The sync effect re-ran here and rewrote the field from plain state.
    expect(below.querySelector('b')?.textContent).toBe('bold');
    expect(below.textContent).toContain('more');
  });

  it('restores formatting under the card when editing a post', async () => {
    renderComposer(vi.fn(), {
      isEditing: true,
      initialText: `Above the card\n\n${LINK}\n\nUnder the card`,
      initialRichTextAfter: 'Under the <i>card</i>',
    });

    const below = await screen.findByTestId('composer-text-after-embed');
    await waitFor(() => {
      expect(below.innerHTML).toContain('<i>card</i>');
    });
  });
});
