import { describe, it, expect, vi, beforeEach } from 'vitest';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { ThemeProvider, createTheme } from '@mui/material/styles';
import { Provider, createStore } from 'jotai';

const showError = vi.hoisted(() => vi.fn());
const showSuccess = vi.hoisted(() => vi.fn());
vi.mock('qapp-core', () => ({ showError, showSuccess }));

const saveImageFromDataUrl = vi.hoisted(() => vi.fn(async () => 'saved'));
const imageFileFrom = vi.hoisted(() =>
  vi.fn(
    async (_src: string, name: string) =>
      new File(['x'], name, { type: 'image/png' })
  )
);
vi.mock('../../utils/saveImage', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../../utils/saveImage')>()),
  saveImageFromDataUrl,
  imageFileFrom,
}));

import { PostPhotoPeek } from '../../components/PostPhotoPeek';
import { composeSeedAtom } from '../../state/global/composeSeed';

const PHOTO = 'data:image/png;base64,iVBORw0KGgo=';
const peek = {
  open: true,
  index: 0,
  origin: {
    rect: { left: 10, top: 200, width: 300, height: 200 },
    aspect: 1.5,
  },
};

function renderPeek(props: Partial<Parameters<typeof PostPhotoPeek>[0]> = {}) {
  const store = createStore();
  const handlers = {
    onClose: vi.fn(),
    onOpenFull: vi.fn(),
    onShareLink: vi.fn(),
  };
  render(
    <Provider store={store}>
      <ThemeProvider theme={createTheme()}>
        <PostPhotoPeek
          peek={peek}
          photos={[PHOTO]}
          authorName="Simon James"
          allowPosting
          {...handlers}
          {...props}
        />
      </ThemeProvider>
    </Provider>
  );
  return { store, ...handlers };
}

describe('PostPhotoPeek', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('lifts the photo over the page with its menu', () => {
    renderPeek();
    expect(screen.getByTestId('photo-peek-image')).toHaveAttribute(
      'src',
      PHOTO
    );
    expect(
      screen.getAllByRole('menuitem').map((item) => item.textContent)
    ).toEqual(['Post photo', 'Save photo', 'Share']);
  });

  it('starts a new post with the photo attached', async () => {
    const { store, onClose } = renderPeek();

    fireEvent.click(screen.getByRole('menuitem', { name: 'Post photo' }));

    await waitFor(() => expect(store.get(composeSeedAtom)).not.toBeNull());
    const media = store.get(composeSeedAtom)!.media ?? [];
    expect(media).toHaveLength(1);
    expect(media[0].type).toBe('image');
    expect(media[0].file.name).toBe('torq-photo-Simon James-1.png');
    expect(onClose).toHaveBeenCalled();
  });

  it('saves the photo under the author’s name', async () => {
    renderPeek();
    fireEvent.click(screen.getByRole('menuitem', { name: 'Save photo' }));
    await waitFor(() =>
      expect(showSuccess).toHaveBeenCalledWith('Image saved')
    );
    expect(saveImageFromDataUrl).toHaveBeenCalledWith(
      PHOTO,
      'torq-photo-Simon James-1.png'
    );
  });

  it('shares the post link when the device cannot share the picture', async () => {
    const { onShareLink } = renderPeek();
    fireEvent.click(screen.getByRole('menuitem', { name: 'Share' }));
    await waitFor(() => expect(onShareLink).toHaveBeenCalled());
  });

  it('does not offer to repost a photo from a private group post', () => {
    renderPeek({ allowPosting: false });
    expect(
      screen.queryByRole('menuitem', { name: 'Post photo' })
    ).not.toBeInTheDocument();
  });

  it('opens the photo full screen when it is tapped, and closes on the backdrop', () => {
    const { onOpenFull, onClose } = renderPeek();
    fireEvent.click(screen.getByTestId('photo-peek-image'));
    expect(onOpenFull).toHaveBeenCalledWith(0);

    onClose.mockClear();
    fireEvent.click(screen.getByTestId('photo-peek'));
    expect(onClose).toHaveBeenCalled();
  });
});
