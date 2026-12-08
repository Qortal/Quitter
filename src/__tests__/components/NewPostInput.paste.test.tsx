import { describe, it, expect, vi, beforeEach } from 'vitest';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { ThemeProvider, createTheme } from '@mui/material/styles';

vi.mock('qapp-core', () => ({
  showError: vi.fn(),
  showSuccess: vi.fn(),
  useGlobal: () => ({ auth: null }),
}));

vi.mock('../../hooks/useMediaInfo', () => ({
  useMediaInfo: () => ({ isHEVC: () => false }),
}));

vi.mock('../../hooks/useVideoMetadata', () => ({
  useVideoMetadata: () => ({ videosWithMetadata: [], isLoading: false }),
}));

import { showError } from 'qapp-core';
import { NewPostInput } from '../../components/NewPostInput';
import { createTestStore, jotaiWrapper } from '../../test/jotaiTestHelpers';

function renderComposer(onPost = vi.fn()) {
  const Wrapper = jotaiWrapper(createTestStore());
  render(
    <Wrapper>
      <ThemeProvider theme={createTheme()}>
        <NewPostInput userName="alice" onPost={onPost} />
      </ThemeProvider>
    </Wrapper>
  );
  return { onPost, editor: screen.getByTestId('new-post-composer') };
}

function clipboard(options: {
  files?: File[];
  items?: Array<{ kind?: string; type: string; getAsFile: () => File | null }>;
  data?: Record<string, string>;
}) {
  return {
    clipboardData: {
      files: options.files || [],
      items: options.items || [],
      getData: (type: string) => options.data?.[type] || '',
    },
  };
}

const PNG_DATA_URL =
  'data:image/png;base64,iVBORw0KGFAKEPNGBYTES0000000000000000000000000000000';

const gridImages = () =>
  Array.from(
    screen.getByTestId('composer-image-grid').querySelectorAll('img')
  ).map((img) => img.getAttribute('src'));

describe('NewPostInput pasted images', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    let next = 0;
    vi.spyOn(URL, 'createObjectURL').mockImplementation(
      () => `blob:image-${++next}`
    );
    vi.spyOn(URL, 'revokeObjectURL').mockImplementation(() => undefined);
  });

  it('attaches a phone paste that only fills clipboard files', () => {
    const { editor, onPost } = renderComposer();
    const photo = new File(['png'], 'Screenshot.png', { type: 'image/png' });

    fireEvent.paste(editor, clipboard({ files: [photo] }));

    expect(gridImages()).toEqual(['blob:image-1']);
    expect(editor.textContent).toBe('');
    fireEvent.click(screen.getByRole('button', { name: 'Post' }));
    expect(onPost.mock.calls[0][0].media).toEqual([
      expect.objectContaining({ type: 'image', file: photo }),
    ]);
  });

  it('attaches an image the keyboard typed but did not name', () => {
    const { editor, onPost } = renderComposer();
    const blank = new File(['png'], '', { type: '' });

    fireEvent.paste(
      editor,
      clipboard({
        items: [{ kind: 'file', type: 'image/png', getAsFile: () => blank }],
      })
    );

    expect(gridImages()).toHaveLength(1);
    fireEvent.click(screen.getByRole('button', { name: 'Post' }));
    const file = onPost.mock.calls[0][0].media[0].file as File;
    expect(file.type).toBe('image/png');
    expect(file.name).toMatch(/^pasted-image-.*\.png$/);
  });

  it('attaches every image in one paste', () => {
    const { editor } = renderComposer();
    fireEvent.paste(
      editor,
      clipboard({
        files: [
          new File(['a'], 'a.png', { type: 'image/png' }),
          new File(['b'], 'b.jpg', { type: 'image/jpeg' }),
        ],
      })
    );
    expect(gridImages()).toEqual(['blob:image-1', 'blob:image-2']);
  });

  it('attaches a picture copied from an app as HTML only', async () => {
    const { editor } = renderComposer();
    fireEvent.paste(
      editor,
      clipboard({ data: { 'text/html': `<img src="${PNG_DATA_URL}">` } })
    );
    await waitFor(() => expect(gridImages()).toHaveLength(1));
    expect(editor.querySelector('img')).toBeNull();
  });

  it('moves a picture the keyboard put in the text into the post', async () => {
    const { editor } = renderComposer();
    editor.innerHTML = `Look <img src="${PNG_DATA_URL}">`;
    fireEvent.input(editor);

    await waitFor(() => expect(gridImages()).toHaveLength(1));
    expect(editor.querySelector('img')).toBeNull();
    expect(editor.textContent).toBe('Look ');
  });

  it('points GIFs to the GIF button instead of dropping them silently', () => {
    const { editor } = renderComposer();
    fireEvent.paste(
      editor,
      clipboard({ files: [new File(['g'], 'fun.gif', { type: 'image/gif' })] })
    );
    expect(screen.queryByTestId('composer-image-grid')).toBeNull();
    expect(showError).toHaveBeenCalledWith(
      expect.stringContaining('Use the GIF button')
    );
  });

  it('pastes text normally when there is no picture', () => {
    const { editor } = renderComposer();
    const range = document.createRange();
    range.selectNodeContents(editor);
    range.collapse(false);
    window.getSelection()?.removeAllRanges();
    window.getSelection()?.addRange(range);

    fireEvent.paste(editor, clipboard({ data: { 'text/plain': 'hello' } }));

    expect(editor.textContent).toBe('hello');
    expect(screen.queryByTestId('composer-image-grid')).toBeNull();
  });

  it('turns a pasted signature into its chain card', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn(async () => ({ ok: false, status: 404, json: async () => ({}) }))
    );
    try {
      const { editor, onPost } = renderComposer();
      const range = document.createRange();
      range.selectNodeContents(editor);
      range.collapse(false);
      window.getSelection()?.removeAllRanges();
      window.getSelection()?.addRange(range);
      const signature =
        '4uXyz9KeQPQ49qRHbL51G6Cqdfx6FRFUj8wJkGkSXpkqJLZAWq4P791mRm9qkpkv1GsiqhdqshW3MEj5FVjaM7tn';

      fireEvent.paste(
        editor,
        clipboard({
          data: { 'text/plain': ` ${signature}\n`, 'text/html': '<b>x</b>' },
        })
      );

      await waitFor(() =>
        expect(document.querySelector('[data-chain-card]')).not.toBeNull()
      );
      fireEvent.click(screen.getByRole('button', { name: 'Post' }));
      expect(onPost.mock.calls[0][0].text).toContain(
        `qortal://APP/Torq/tx/${signature}`
      );
    } finally {
      vi.unstubAllGlobals();
    }
  });
});

describe('NewPostInput image preview', () => {
  beforeEach(() => {
    let next = 0;
    vi.spyOn(URL, 'createObjectURL').mockImplementation(
      () => `blob:image-${++next}`
    );
    vi.spyOn(URL, 'revokeObjectURL').mockImplementation(() => undefined);
  });

  it('shows pictures in the post grid, with remove and rearrange', () => {
    const { editor, onPost } = renderComposer();
    const [a, b, c] = ['a.png', 'b.png', 'c.png'].map(
      (name) => new File([name], name, { type: 'image/png' })
    );
    fireEvent.paste(editor, clipboard({ files: [a, b, c] }));

    expect(gridImages()).toEqual([
      'blob:image-1',
      'blob:image-2',
      'blob:image-3',
    ]);

    fireEvent.click(screen.getAllByLabelText('Move image right')[0]);
    expect(gridImages()).toEqual([
      'blob:image-2',
      'blob:image-1',
      'blob:image-3',
    ]);

    fireEvent.click(screen.getByLabelText('Remove image 3'));
    expect(gridImages()).toEqual(['blob:image-2', 'blob:image-1']);

    fireEvent.click(screen.getByRole('button', { name: 'Post' }));
    expect(
      onPost.mock.calls[0][0].media.map((item: { file: File }) => item.file)
    ).toEqual([b, a]);
  });
});
