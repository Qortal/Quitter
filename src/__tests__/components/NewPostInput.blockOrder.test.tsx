import { beforeEach, describe, expect, it, vi } from 'vitest';
import {
  fireEvent,
  render,
  screen,
  waitFor,
  within,
} from '@testing-library/react';
import { ThemeProvider, createTheme } from '@mui/material/styles';

vi.mock('qapp-core', () => ({
  showError: vi.fn(),
  showSuccess: vi.fn(),
  useGlobal: () => ({ auth: { name: 'bob', address: 'ADDR' } }),
}));

vi.mock('../../hooks/useMediaInfo', () => ({
  useMediaInfo: () => ({ isHEVC: () => false }),
}));

vi.mock('../../hooks/useVideoMetadata', () => ({
  useVideoMetadata: () => ({ videosWithMetadata: [], isLoading: false }),
}));

vi.mock('../../components/GifImage', () => ({
  GifImage: ({ gif }: { gif: { identifier: string } }) => (
    <img alt={`gif-${gif.identifier}`} src={`/gifs/${gif.identifier}`} />
  ),
  GifViewportContext: {
    Provider: ({ children }: { children: unknown }) => children,
  },
}));

import { NewPostInput } from '../../components/NewPostInput';
import { NewPostModal } from '../../components/NewPostModal';
import type { MediaAttachment } from '../../utils/postQdn';
import { createLibraryGifAttachment } from '../../utils/libraryGifs';
import { createTestStore, jotaiWrapper } from '../../test/jotaiTestHelpers';
import { resetComposerDrafts } from '../../utils/composerDrafts';

const APP = 'qortal://APP/Q-Mail';

type ComposerProps = Partial<Parameters<typeof NewPostInput>[0]>;

function renderComposer(props: ComposerProps = {}) {
  const onPost = vi.fn().mockResolvedValue(undefined);
  const Wrapper = jotaiWrapper(createTestStore());
  const view = render(
    <Wrapper>
      <ThemeProvider theme={createTheme()}>
        <NewPostInput userName="bob" onPost={onPost} {...props} />
      </ThemeProvider>
    </Wrapper>
  );
  return { onPost, ...view };
}

function imageFile(name: string) {
  return new File(['fake-image'], name, { type: 'image/png' });
}

function photo(name: string): MediaAttachment {
  return { type: 'image', file: imageFile(name), preview: `blob:${name}` };
}

function addImages(files: File[]) {
  const input = document.querySelector(
    'input[type="file"][accept*="image/jpeg"]'
  ) as HTMLInputElement;
  Object.defineProperty(input, 'files', { configurable: true, value: files });
  fireEvent.change(input);
}

async function writeCard(url: string) {
  const editor = screen.getByTestId('new-post-composer');
  editor.textContent = url;
  fireEvent.input(editor);
  await screen.findByTestId('composer-card-embed');
}

/** The composer's blocks, top to bottom, by what they hold. */
function blockOrder() {
  return Array.from(document.querySelectorAll('[data-composer-block]')).map(
    (element) => {
      const block = element.getAttribute('data-composer-block') || '';
      return block.startsWith('card:') ? 'card' : block;
    }
  );
}

async function publish(onPost: ReturnType<typeof vi.fn>) {
  fireEvent.click(screen.getByRole('button', { name: 'Post' }));
  await waitFor(() => expect(onPost).toHaveBeenCalled());
  return onPost.mock.calls[0][0] as { text: string; layout?: string[] };
}

function gif(identifier: string): MediaAttachment {
  return createLibraryGifAttachment({
    name: 'Alice',
    identifier,
    service: 'IMAGE',
    description: identifier,
  } as Parameters<typeof createLibraryGifAttachment>[0]) as MediaAttachment;
}

describe('rearranging what is under a post', () => {
  beforeEach(() => {
    resetComposerDrafts();
    vi.spyOn(window, 'alert').mockImplementation(() => undefined);
    vi.spyOn(URL, 'createObjectURL').mockImplementation(
      (value) => `blob:${(value as File).name}`
    );
    vi.spyOn(URL, 'revokeObjectURL').mockImplementation(() => undefined);
    (globalThis as unknown as { qortalRequest: unknown }).qortalRequest = vi
      .fn()
      .mockResolvedValue({});
  });

  it('offers no arrows with only one thing under the text', async () => {
    const { onPost } = renderComposer();
    addImages([imageFile('one.png')]);

    expect(screen.queryByRole('button', { name: /^Move photo / })).toBeNull();
    expect((await publish(onPost)).layout).toBeUndefined();
  });

  it('puts what is added later under what is there', async () => {
    const { onPost } = renderComposer();
    addImages([imageFile('one.png')]);
    await writeCard(APP);

    expect(blockOrder()).toEqual(['photos', 'card']);
    expect((await publish(onPost)).layout).toEqual(['photos', 'card']);
  });

  it('moves photos above a card with the arrows, and publishes that order', async () => {
    const { onPost } = renderComposer();
    await writeCard(APP);
    addImages([imageFile('one.png'), imageFile('two.png')]);
    expect(blockOrder()).toEqual(['card', 'photos']);

    const photos = document.querySelector(
      '[data-composer-block="photos"]'
    ) as HTMLElement;
    expect(
      within(photos).getByRole('button', { name: 'Move photos down' })
    ).toBeDisabled();
    fireEvent.click(
      within(photos).getByRole('button', { name: 'Move photos up' })
    );

    expect(blockOrder()).toEqual(['photos', 'card']);
    const content = await publish(onPost);
    expect(content.layout).toEqual(['photos', 'card']);
    expect(content.text).toContain(APP);
  });

  it('moves a block dragged by its handle onto another', async () => {
    renderComposer();
    await writeCard(APP);
    addImages([imageFile('one.png'), imageFile('two.png')]);

    const photos = document.querySelector(
      '[data-composer-block="photos"]'
    ) as HTMLElement;
    const card = screen.getByTestId('composer-card-embed');
    const dataTransfer = {
      effectAllowed: '',
      dropEffect: '',
      setData: vi.fn(),
      getData: vi.fn(() => ''),
      setDragImage: vi.fn(),
    };
    fireEvent.dragStart(within(photos).getByTestId('composer-block-handle'), {
      dataTransfer,
    });
    fireEvent.dragOver(card, { dataTransfer });
    fireEvent.drop(card, { dataTransfer });

    expect(blockOrder()).toEqual(['photos', 'card']);
    expect(dataTransfer.setData).toHaveBeenCalledWith(
      'application/x-torq-block',
      'photos'
    );
  });

  it('drops a block on a photo without moving the photos', async () => {
    renderComposer();
    addImages([imageFile('one.png'), imageFile('two.png')]);
    await writeCard(APP);
    expect(blockOrder()).toEqual(['photos', 'card']);

    const dataTransfer = {
      effectAllowed: '',
      dropEffect: '',
      setData: vi.fn(),
      getData: vi.fn(() => ''),
      setDragImage: vi.fn(),
    };
    fireEvent.dragStart(screen.getByTestId('composer-card-handle'), {
      dataTransfer,
    });
    const second = screen.getByAltText('two.png');
    fireEvent.dragOver(second, { dataTransfer });
    fireEvent.drop(second, { dataTransfer });

    expect(blockOrder()).toEqual(['card', 'photos']);
    const first = screen.getByAltText('one.png');
    expect(
      first.compareDocumentPosition(screen.getByAltText('two.png')) &
        Node.DOCUMENT_POSITION_FOLLOWING
    ).toBeTruthy();
  });

  it('moves a GIF among the GIFs only', () => {
    renderComposer({
      initialMedia: [photo('one.png'), gif('dance'), gif('spin')],
    });

    fireEvent.click(screen.getAllByLabelText('Move gif left')[1]);

    const spin = screen.getByAltText('gif-spin');
    expect(
      spin.compareDocumentPosition(screen.getByAltText('gif-dance')) &
        Node.DOCUMENT_POSITION_FOLLOWING
    ).toBeTruthy();
    expect(screen.getAllByLabelText('Move gif left')[0]).toBeDisabled();
    expect(screen.getByAltText('one.png')).toBeInTheDocument();
  });

  it('moves the GIFs as one block', async () => {
    const { onPost } = renderComposer({
      initialMedia: [photo('one.png'), gif('dance')],
    });
    expect(blockOrder()).toEqual(['gifs', 'photos']);

    fireEvent.click(screen.getByRole('button', { name: 'Move GIF down' }));

    expect(blockOrder()).toEqual(['photos', 'gifs']);
    expect((await publish(onPost)).layout).toEqual(['photos', 'gifs']);
  });

  it('places the audio and the other files apart', async () => {
    const file = (name: string, type: string): MediaAttachment => ({
      type: 'file',
      file: new File(['x'], name, { type }),
      preview: '',
    });
    const { onPost } = renderComposer({
      initialMedia: [
        file('notes.pdf', 'application/pdf'),
        file('song.mp3', 'audio/mpeg'),
      ],
    });
    expect(blockOrder()).toEqual(['audio', 'files']);

    fireEvent.click(screen.getByRole('button', { name: 'Move file up' }));

    expect(blockOrder()).toEqual(['files', 'audio']);
    expect((await publish(onPost)).layout).toEqual(['files', 'audio']);
  });

  it('opens a post to edit in its saved order', () => {
    renderComposer({
      isEditing: true,
      initialText: APP,
      initialMedia: [photo('one.png')],
      initialLayout: ['photos', 'card'],
    });

    expect(blockOrder()).toEqual(['photos', 'card']);
  });

  it('opens a post to edit in its saved order from the Edit Post window', () => {
    const Wrapper = jotaiWrapper(createTestStore());
    render(
      <Wrapper>
        <ThemeProvider theme={createTheme()}>
          <NewPostModal
            open
            onClose={() => {}}
            onPost={() => {}}
            userName="bob"
            isEditing
            initialText={APP}
            initialMedia={[photo('one.png')]}
            initialLayout={['photos', 'card']}
          />
        </ThemeProvider>
      </Wrapper>
    );

    expect(screen.getByText('Edit Post')).toBeInTheDocument();
    expect(blockOrder()).toEqual(['photos', 'card']);
  });

  it('keeps the order with a draft', async () => {
    const first = renderComposer({ draftKey: 'post' });
    await writeCard(APP);
    addImages([imageFile('one.png')]);
    fireEvent.click(screen.getByRole('button', { name: 'Move photo up' }));
    expect(blockOrder()).toEqual(['photos', 'card']);
    first.unmount();

    renderComposer({ draftKey: 'post' });
    expect(blockOrder()).toEqual(['photos', 'card']);
  });
});
