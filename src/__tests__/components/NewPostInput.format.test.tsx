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

import { NewPostInput } from '../../components/NewPostInput';
import { createTestStore, jotaiWrapper } from '../../test/jotaiTestHelpers';

function renderComposer(onPost: (content: unknown) => void = vi.fn()) {
  const Wrapper = jotaiWrapper(createTestStore());
  return render(
    <Wrapper>
      <ThemeProvider theme={createTheme()}>
        <NewPostInput userName="alice" onPost={onPost} />
      </ThemeProvider>
    </Wrapper>
  );
}

describe('NewPostInput text formatting', () => {
  afterEach(() => {
    vi.restoreAllMocks();
    Reflect.deleteProperty(document, 'queryCommandState');
  });

  it('turns formatting on and marks Bold when pressing Ctrl+B', () => {
    vi.spyOn(document, 'execCommand').mockReturnValue(true);
    Object.defineProperty(document, 'queryCommandState', {
      configurable: true,
      value: (command: string) => command === 'bold',
    });
    renderComposer();
    expect(screen.queryByRole('toolbar', { name: 'Text formatting' })).toBeNull();

    fireEvent.keyDown(screen.getByTestId('new-post-composer'), {
      key: 'b',
      code: 'KeyB',
      ctrlKey: true,
    });

    expect(
      screen.getByRole('toolbar', { name: 'Text formatting' })
    ).toBeInTheDocument();
    expect(screen.getByLabelText('Bold')).toHaveAttribute('aria-pressed', 'true');
    expect(document.execCommand).toHaveBeenCalledWith('bold', false);
  });

  it('turns formatting on from Ctrl+B even when the toolbar button is focused', () => {
    vi.spyOn(document, 'execCommand').mockReturnValue(true);
    Object.defineProperty(document, 'queryCommandState', {
      configurable: true,
      value: (command: string) => command === 'bold',
    });
    renderComposer();

    fireEvent.keyDown(screen.getByLabelText('Text formatting'), {
      key: 'b',
      code: 'KeyB',
      ctrlKey: true,
    });

    expect(
      screen.getByRole('toolbar', { name: 'Text formatting' })
    ).toBeInTheDocument();
    expect(screen.getByLabelText('Bold')).toHaveAttribute('aria-pressed', 'true');
  });

  it('applies the matching shortcut for italic, underline, and lists', () => {
    const exec = vi.spyOn(document, 'execCommand').mockReturnValue(true);
    renderComposer();
    const editor = screen.getByTestId('new-post-composer');

    fireEvent.keyDown(editor, { key: 'i', code: 'KeyI', ctrlKey: true });
    fireEvent.keyDown(editor, { key: 'u', code: 'KeyU', ctrlKey: true });
    fireEvent.keyDown(editor, {
      key: '*',
      code: 'Digit8',
      ctrlKey: true,
      shiftKey: true,
    });
    fireEvent.keyDown(editor, {
      key: '_',
      code: 'Minus',
      ctrlKey: true,
      shiftKey: true,
    });
    fireEvent.keyDown(editor, {
      key: '&',
      code: 'Digit7',
      ctrlKey: true,
      shiftKey: true,
    });

    expect(exec).toHaveBeenCalledWith('italic', false);
    expect(exec).toHaveBeenCalledWith('underline', false);
    expect(exec).toHaveBeenCalledWith('insertUnorderedList', false);
    expect(exec).toHaveBeenCalledWith('insertOrderedList', false);
    expect(
      screen.getByRole('toolbar', { name: 'Text formatting' })
    ).toBeInTheDocument();
  });

  it('opens a simple toolbar from the button to the right of emoji', () => {
    renderComposer();
    expect(screen.queryByRole('toolbar', { name: 'Text formatting' })).toBeNull();
    const format = screen.getByLabelText('Text formatting');
    const emoji = screen.getByTitle('Add emoji');
    expect(emoji.compareDocumentPosition(format)).toBe(
      Node.DOCUMENT_POSITION_FOLLOWING
    );
    expect(format.querySelector('svg')).toHaveStyle({ fontSize: '24px' });

    fireEvent.click(screen.getByLabelText('Text formatting'));

    expect(
      screen.getByRole('toolbar', { name: 'Text formatting' })
    ).toBeInTheDocument();
    expect(screen.getByLabelText('Bold')).toBeInTheDocument();
    expect(screen.getByLabelText('Italic')).toBeInTheDocument();
    expect(screen.getByLabelText('Underline')).toBeInTheDocument();
    expect(screen.getByLabelText('Bullet list')).toBeInTheDocument();
    expect(screen.getByLabelText('Dash list')).toBeInTheDocument();
    expect(screen.getByLabelText('Numbered list')).toBeInTheDocument();
  });

  it('publishes sanitized richText and readable plain text', () => {
    const onPost = vi.fn();
    renderComposer(onPost);

    const editor = screen.getByTestId('new-post-composer');
    editor.innerHTML = '<b>Hello</b> world';
    fireEvent.input(editor);
    fireEvent.click(screen.getByRole('button', { name: 'Post' }));

    expect(onPost).toHaveBeenCalledWith(
      expect.objectContaining({
        text: 'Hello world',
        richText: '<b>Hello</b> world',
      })
    );
  });

  it('inserts a paragraph gap with Enter while italic is on', () => {
    renderComposer();
    const editor = screen.getByTestId('new-post-composer');
    editor.innerHTML = '<i>Hello</i>';
    fireEvent.input(editor);
    const text = editor.querySelector('i')?.firstChild as Text;
    const range = document.createRange();
    range.setStart(text, text.length);
    range.collapse(true);
    const selection = window.getSelection()!;
    selection.removeAllRanges();
    selection.addRange(range);

    fireEvent.keyDown(editor, { key: 'Enter' });

    expect(editor.textContent).toMatch(/Hello\n\n/);
    expect(editor.querySelector('i')?.textContent).toBe('Hello');
  });

  it('removes a dash list when backspacing at the start of the item', () => {
    renderComposer();
    fireEvent.click(screen.getByLabelText('Text formatting'));
    const editor = screen.getByTestId('new-post-composer');
    editor.innerHTML = '<ul data-list="dash"><li>Item</li></ul>';
    fireEvent.input(editor);
    const text = editor.querySelector('li')?.firstChild as Text;
    const range = document.createRange();
    range.setStart(text, 0);
    range.collapse(true);
    const selection = window.getSelection()!;
    selection.removeAllRanges();
    selection.addRange(range);

    fireEvent.keyDown(editor, { key: 'Backspace' });

    expect(editor.querySelector('ul')).toBeNull();
    expect(editor.textContent).toBe('Item');
  });

  it('keeps markdown formatting when pasting into the composer', () => {
    renderComposer();
    const editor = screen.getByTestId('new-post-composer');
    editor.focus();
    const range = document.createRange();
    range.selectNodeContents(editor);
    range.collapse(true);
    const selection = window.getSelection()!;
    selection.removeAllRanges();
    selection.addRange(range);

    fireEvent.paste(editor, {
      clipboardData: {
        items: [],
        getData: (type: string) =>
          type === 'text/plain'
            ? '**Hello**\n- Milk\n- Eggs'
            : '',
      },
    });

    expect(editor.querySelector('b')?.textContent).toBe('Hello');
    expect(editor.querySelector('ul')?.getAttribute('data-list')).toBe('dash');
    expect(editor.querySelectorAll('li')).toHaveLength(2);
  });

  it('does not flatten formatted HTML when the editor blurs', async () => {
    renderComposer();
    const editor = screen.getByTestId('new-post-composer');
    editor.innerHTML = '<i>Keep me</i>';
    fireEvent.input(editor);
    fireEvent.blur(editor);

    await waitFor(() => {
      expect(editor.innerHTML).toContain('<i>Keep me</i>');
    });
  });
});
