import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, fireEvent, render, screen } from '@testing-library/react';
import { fakeIntersectionObserver } from '../../test/fakeIntersectionObserver';
import type { QdnImageWaitResult } from '../../utils/qdnImageWait';

type Wait = {
  resolve: (result: QdnImageWaitResult) => void;
  signal: AbortSignal;
  timeoutMs: number;
};

const { waits } = vi.hoisted(() => ({ waits: [] as Wait[] }));

vi.mock('../../utils/qdnImageWait', async (importOriginal) => {
  const actual =
    await importOriginal<typeof import('../../utils/qdnImageWait')>();
  return {
    ...actual,
    waitForQdnImage: vi.fn(
      (
        _resource: unknown,
        options: { signal: AbortSignal; timeoutMs: number }
      ) =>
        new Promise<QdnImageWaitResult>((resolve) => {
          waits.push({ resolve, ...options });
          options.signal.addEventListener('abort', () => resolve('stopped'));
        })
    ),
  };
});

import { LazyImage } from '../../components/LazyImage';
import { QDN_IMAGE_WAIT_MS, waitForQdnImage } from '../../utils/qdnImageWait';
import {
  holdPostImageUrls,
  resetPostImageObjectUrls,
  shownPostImageUrl,
} from '../../utils/postImageObjectUrls';
import { FeedWindowNearContext } from '../../hooks/useFeedWindowNear';

// The meme Juan Qortal linked in a post, as the feed card asks for it.
const MEME = '/arbitrary/IMAGE/Juan%20Qortal/meme-698fd6808536';
const PHOTO = 'data:image/webp;base64,UklGRgAAAABXRUJQ';

let io: ReturnType<typeof fakeIntersectionObserver>;

function renderNearScreen(src: string, onParentClick = vi.fn()) {
  const view = render(
    <div onClick={onParentClick}>
      <LazyImage src={src} alt="Media 1" />
    </div>
  );
  const wrapper = view.container.firstElementChild!
    .firstElementChild as Element;
  io.report(wrapper, true);
  return { ...view, wrapper };
}

function loadAs(image: HTMLElement, width: number, height: number) {
  Object.defineProperty(image, 'naturalWidth', { value: width });
  Object.defineProperty(image, 'naturalHeight', { value: height });
  fireEvent.load(image);
}

async function settleWait(index: number, result: QdnImageWaitResult) {
  await act(async () => {
    waits[index].resolve(result);
  });
}

describe('LazyImage', () => {
  beforeEach(() => {
    waits.length = 0;
    vi.mocked(waitForQdnImage).mockClear();
    io = fakeIntersectionObserver();
  });

  afterEach(() => {
    io.restore();
  });

  it('keeps loading a linked meme the node is still fetching, then shows it', async () => {
    const { container } = renderNearScreen(MEME);
    fireEvent.error(screen.getByAltText('Media 1'));

    // No broken image, no alt text, no failure: still loading.
    expect(screen.queryByAltText('Media 1')).toBeNull();
    expect(screen.queryByText('Failed to load')).toBeNull();
    expect(container.querySelector('.MuiSkeleton-root')).not.toBeNull();
    expect(waitForQdnImage).toHaveBeenCalledWith(
      {
        service: 'IMAGE',
        name: 'Juan Qortal',
        identifier: 'meme-698fd6808536',
      },
      expect.objectContaining({ timeoutMs: expect.any(Number) })
    );
    expect(waits[0].timeoutMs).toBeGreaterThan(QDN_IMAGE_WAIT_MS - 1_000);

    await settleWait(0, 'ready');
    const image = screen.getByAltText('Media 1');
    // A fresh URL, so the failed answer is not reused.
    expect(image).toHaveAttribute('src', `${MEME}?retry=1`);
    fireEvent.load(image);
    expect(container.querySelector('.MuiSkeleton-root')).toBeNull();
  });

  it('stops waiting while scrolled away and carries on when back', async () => {
    const { wrapper } = renderNearScreen(MEME);
    fireEvent.error(screen.getByAltText('Media 1'));
    expect(waits).toHaveLength(1);

    io.report(wrapper, false);
    expect(waits[0].signal.aborted).toBe(true);

    io.report(wrapper, true);
    expect(waits).toHaveLength(2);
    // The same deadline: scrolling does not make the wait last forever.
    expect(waits[1].timeoutMs).toBeLessThanOrEqual(waits[0].timeoutMs);

    await settleWait(1, 'ready');
    expect(screen.getByAltText('Media 1')).toBeInTheDocument();
  });

  it('stops waiting when the card goes away', () => {
    const { unmount } = renderNearScreen(MEME);
    fireEvent.error(screen.getByAltText('Media 1'));
    unmount();
    expect(waits[0].signal.aborted).toBe(true);
  });

  it('says it failed once the node gives up, and a tap tries again', async () => {
    const onParentClick = vi.fn();
    renderNearScreen(MEME, onParentClick);
    fireEvent.error(screen.getByAltText('Media 1'));
    await settleWait(0, 'failed');

    expect(screen.queryByAltText('Media 1')).toBeNull();
    const retry = screen.getByRole('button', { name: /failed to load/i });
    expect(retry).toHaveTextContent('Tap to retry');

    fireEvent.click(retry);
    // The tap retries the picture; it does not open the post.
    expect(onParentClick).not.toHaveBeenCalled();
    expect(
      screen.queryByRole('button', { name: /failed to load/i })
    ).toBeNull();
    expect(screen.getByAltText('Media 1')).toHaveAttribute(
      'src',
      `${MEME}?retry=1`
    );
  });

  it('gives up on a picture that keeps failing although the node has it', async () => {
    renderNearScreen(MEME);
    fireEvent.error(screen.getByAltText('Media 1'));
    await settleWait(0, 'ready');
    fireEvent.error(screen.getByAltText('Media 1'));
    await settleWait(1, 'ready');
    fireEvent.error(screen.getByAltText('Media 1'));

    expect(waits).toHaveLength(2);
    expect(
      screen.getByRole('button', { name: /failed to load/i })
    ).toBeInTheDocument();
  });

  it('shows its own placeholder, not a broken image, for a photo that fails', () => {
    renderNearScreen(PHOTO);
    fireEvent.error(screen.getByAltText('Media 1'));

    // A photo stored in the post is not on its way from anywhere.
    expect(waitForQdnImage).not.toHaveBeenCalled();
    expect(screen.queryByAltText('Media 1')).toBeNull();
    expect(
      screen.getByRole('button', { name: /failed to load/i })
    ).toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: /failed to load/i }));
    expect(screen.getByAltText('Media 1')).toHaveAttribute('src', PHOTO);
  });

  it('holds the space of a picture seen before while it loads again', () => {
    const tall = '/arbitrary/IMAGE/Juan%20Qortal/tall-meme-seen';
    const first = renderNearScreen(tall);
    // A picture not seen before holds a default shape.
    expect(getComputedStyle(first.wrapper).aspectRatio).toBe('16/9');
    loadAs(screen.getByAltText('Media 1'), 600, 1800);
    // Once loaded, the picture itself sets the height.
    expect(getComputedStyle(first.wrapper).aspectRatio).toBe('auto');
    first.unmount();

    // Back in the feed, its own shape is held, so nothing jumps.
    const again = renderNearScreen(tall);
    expect(getComputedStyle(again.wrapper).aspectRatio).toBe('600/1800');
  });

  it('holds the shape of a stored picture that comes back under a new blob: URL', () => {
    vi.useFakeTimers();
    const original = {
      create: URL.createObjectURL,
      revoke: URL.revokeObjectURL,
    };
    let made = 0;
    URL.createObjectURL = vi.fn(() => {
      made += 1;
      return `blob:torq/${made}`;
    }) as typeof URL.createObjectURL;
    URL.revokeObjectURL = vi.fn();
    try {
      // A tall picture stored in the post, as base64.
      const stored = 'iVBORw0KGgoAAAANSUhEUgAAAAEAAAAC';
      const firstUrl = shownPostImageUrl(stored);
      const release = holdPostImageUrls([firstUrl]);
      const first = renderNearScreen(firstUrl);
      loadAs(screen.getByAltText('Media 1'), 600, 1800);
      first.unmount();
      release();
      // A minute later the feed has let it go, and its blob: URL with it.
      act(() => {
        vi.advanceTimersByTime(60_000);
      });

      const secondUrl = shownPostImageUrl(stored);
      expect(secondUrl).not.toBe(firstUrl);
      const again = renderNearScreen(secondUrl);
      expect(getComputedStyle(again.wrapper).aspectRatio).toBe('600/1800');
    } finally {
      resetPostImageObjectUrls();
      URL.createObjectURL = original.create;
      URL.revokeObjectURL = original.revoke;
      vi.useRealTimers();
    }
  });

  it('loads in a feed card the window brought near, before it is on screen', () => {
    const off = render(<LazyImage src={MEME} alt="Off screen" />);
    expect(screen.queryByAltText('Off screen')).toBeNull();
    off.unmount();

    render(
      <FeedWindowNearContext.Provider value={true}>
        <LazyImage src={MEME} alt="Near" />
      </FeedWindowNearContext.Provider>
    );
    // Not lazy: in Hub's frame Chrome would wait until it is on screen.
    expect(screen.getByAltText('Near')).toHaveAttribute('loading', 'eager');
  });

  it('measures for the crop hint when the box is laid out, not while it mounts', () => {
    let report: (() => void) | undefined;
    vi.stubGlobal(
      'ResizeObserver',
      class {
        constructor(callback: () => void) {
          report = callback;
        }
        observe() {}
        disconnect() {}
      }
    );
    try {
      const view = render(
        <LazyImage src={MEME} alt="Tall meme" showCropHint />
      );
      io.report(view.container.firstElementChild!, true);
      const image = screen.getByAltText('Tall meme');
      const readHeight = vi.fn(() => 400);
      Object.defineProperty(image, 'clientWidth', { value: 600 });
      Object.defineProperty(image, 'clientHeight', { get: readHeight });
      loadAs(image, 600, 1800);

      // Reading it now would make the browser lay out the page there and then.
      expect(readHeight).not.toHaveBeenCalled();
      expect(screen.queryByTestId('image-crop-hint')).toBeNull();

      act(() => report?.());
      expect(screen.getByTestId('image-crop-hint')).toBeInTheDocument();
    } finally {
      vi.unstubAllGlobals();
    }
  });

  it("holds a new picture's space, not the last picture's", () => {
    const { wrapper, rerender } = renderNearScreen(
      '/arbitrary/IMAGE/Juan%20Qortal/tall-meme-before'
    );
    loadAs(screen.getByAltText('Media 1'), 600, 1800);

    rerender(
      <div>
        <LazyImage
          src="/arbitrary/IMAGE/Juan%20Qortal/wide-photo-after"
          alt="Media 1"
        />
      </div>
    );
    expect(getComputedStyle(wrapper).aspectRatio).toBe('16/9');
  });

  it('does not mix up two links that start alike', () => {
    const post = '/arbitrary/IMAGE/Juan%20Qortal/qimage-Juan-Qortal-post-';
    const first = renderNearScreen(`${post}0001`);
    loadAs(screen.getByAltText('Media 1'), 600, 1800);
    first.unmount();

    const second = renderNearScreen(`${post}0002`);
    expect(getComputedStyle(second.wrapper).aspectRatio).toBe('16/9');
  });

  it('runs no timer of its own just by being loaded', async () => {
    vi.useFakeTimers();
    try {
      vi.resetModules();
      await import('../../components/LazyImage');
      // Its picture-shape cache used to be swept by a timer that never stopped.
      expect(vi.getTimerCount()).toBe(0);
    } finally {
      vi.useRealTimers();
    }
  });
});
