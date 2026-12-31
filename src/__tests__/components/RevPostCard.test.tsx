import { beforeEach, describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen } from '@testing-library/react';

vi.mock('qapp-core', () => ({
  EnumCollisionStrength: { HIGH: 'HIGH' },
  objectToBase64: vi.fn(),
  useGlobal: vi.fn(() => ({ auth: { name: 'viewer' } })),
}));

vi.mock('../../utils/revPostCard', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../../utils/revPostCard')>()),
  loadRevPostCard: vi.fn(),
  peekRevPostCard: vi.fn(() => null),
}));

import { RevStage } from '../../components/revs/RevStage';
import type { RevStageActions } from '../../components/revs/revStageContext';
import type {
  RevFrame,
  RevLinkLayer,
  RevPostSnapshot,
} from '../../utils/revLayers';
import { loadRevPostCard, peekRevPostCard } from '../../utils/revPostCard';

const frame: RevFrame = {
  background: '#000000',
  media: { x: 540, y: 960, scale: 1, rotation: 0 },
};
const photo = {
  type: 'image' as const,
  src: 'blob:photo',
  width: 1080,
  height: 1920,
};
const postUrl = 'qortal://APP/Torq/post/bob/post-1';
const replyUrl = 'qortal://APP/Torq/post/bob/post-1/reply/reply-9';
const pixel =
  'data:image/webp;base64,UklGRhoAAABXRUJQVlA4TA0AAAAvAAAAEAcQERGIiP4HAA==';
const at = new Date(2026, 9, 7, 12).getTime();
const snapshot: RevPostSnapshot = {
  name: 'bob',
  text: 'Morning on Qortal',
  at,
  image: pixel,
};
const LOOKS = ['postcard', 'glass', 'polaroid', 'quote'];

function sticker(overrides: Partial<RevLinkLayer> = {}): RevLinkLayer {
  return {
    id: 'l',
    type: 'link',
    z: 1,
    x: 540,
    y: 960,
    scale: 1,
    rotation: 0,
    url: postUrl,
    variant: 0,
    post: snapshot,
    ...overrides,
  };
}

function show(layer: RevLinkLayer, actions?: RevStageActions) {
  return render(
    <RevStage media={photo} frame={frame} layers={[layer]} actions={actions} />
  );
}

/** A promise the test settles when it likes. */
function deferred<T>() {
  let resolve!: (value: T) => void;
  const promise = new Promise<T>((done) => {
    resolve = done;
  });
  return { promise, resolve };
}

describe('Rev post cards', () => {
  beforeEach(() => {
    vi.mocked(loadRevPostCard).mockReset();
    vi.mocked(peekRevPostCard).mockReturnValue(null);
  });

  it('draws each of the four looks from the card the Rev carries', () => {
    LOOKS.forEach((look, variant) => {
      const { container, unmount } = show(sticker({ variant }));
      expect(
        container.querySelector(`[data-post-card="${look}"]`)
      ).not.toBeNull();
      expect(screen.getByText('Morning on Qortal')).toBeInTheDocument();
      expect(screen.getAllByText(/bob/).length).toBeGreaterThan(0);
      // The quote look is words only.
      expect(Boolean(container.querySelector(`img[src="${pixel}"]`))).toBe(
        look !== 'quote'
      );
      unmount();
    });
    expect(loadRevPostCard).not.toHaveBeenCalled();
  });

  it('postmarks the postcard with the day it was posted', () => {
    show(sticker());
    expect(screen.getByText('7 Oct')).toBeInTheDocument();
    expect(screen.getByText('2026')).toBeInTheDocument();
    expect(screen.getByText('Torq post')).toBeInTheDocument();
  });

  it('goes without a picture when the post has none', () => {
    const words = { ...snapshot, image: undefined };
    LOOKS.forEach((look, variant) => {
      const { container, unmount } = show(sticker({ variant, post: words }));
      expect(
        container.querySelector(`[data-post-card="${look}"]`)
      ).not.toBeNull();
      expect(container.querySelector('img[src^="data:"]')).toBeNull();
      expect(screen.getByText('Morning on Qortal')).toBeInTheDocument();
      unmount();
    });
    // The polaroid shows a big quote mark where the photo would be.
    show(sticker({ variant: 2, post: words }));
    expect(screen.getByText('“')).toBeInTheDocument();
  });

  it('shows the words as words, never as markup', () => {
    const { container } = show(
      sticker({
        post: { ...snapshot, text: '<img src=x onerror=alert(1)>' },
      })
    );
    expect(
      screen.getByText('<img src=x onerror=alert(1)>')
    ).toBeInTheDocument();
    expect(container.querySelector('img[src="x"]')).toBeNull();
  });

  it('keeps a subscribers-only post closed', () => {
    const { container } = show(
      sticker({ post: { name: 'bob', text: '', locked: true } })
    );
    expect(screen.getByText('Subscribers only')).toBeInTheDocument();
    expect(container.querySelector('img[src^="data:"]')).toBeNull();
  });

  it('loads the card of a Rev made without one', async () => {
    const pending = deferred<RevPostSnapshot | null>();
    vi.mocked(loadRevPostCard).mockReturnValue(pending.promise);
    show(sticker({ post: undefined }));
    expect(screen.getByRole('status', { name: 'Loading post' })).toBeVisible();
    expect(loadRevPostCard).toHaveBeenCalledWith(postUrl);

    pending.resolve(snapshot);
    expect(await screen.findByText('Morning on Qortal')).toBeInTheDocument();
    expect(screen.queryByRole('status')).toBeNull();
  });

  it('shows what the link says when the post cannot be loaded', async () => {
    vi.mocked(loadRevPostCard).mockResolvedValue(null);
    show(sticker({ post: undefined }));
    expect(await screen.findByText('A post by bob')).toBeInTheDocument();
    expect(screen.getAllByText('bob').length).toBeGreaterThan(0);
  });

  it('does not name the post’s author as a reply’s', async () => {
    vi.mocked(loadRevPostCard).mockResolvedValue(null);
    show(sticker({ url: replyUrl, post: undefined }));
    expect(
      await screen.findByText("A reply in bob's thread")
    ).toBeInTheDocument();
    expect(screen.queryByText('bob')).toBeNull();
    expect(screen.getByText('Torq reply')).toBeInTheDocument();
  });

  it('fetches nothing in small previews', () => {
    show(sticker({ post: undefined }), { interactive: false, lite: true });
    expect(loadRevPostCard).not.toHaveBeenCalled();
    expect(screen.getByText('A post by bob')).toBeInTheDocument();
  });

  it('shows a card already loaded, even in small previews', () => {
    vi.mocked(peekRevPostCard).mockReturnValue(snapshot);
    show(sticker({ post: undefined }), { interactive: false, lite: true });
    expect(screen.getByText('Morning on Qortal')).toBeInTheDocument();
    expect(loadRevPostCard).not.toHaveBeenCalled();
  });

  it('opens the post when tapped in the viewer', () => {
    const onLink = vi.fn();
    show(sticker({ variant: 1 }), { interactive: true, onLink });
    fireEvent.click(screen.getByRole('button', { name: 'Open post by bob' }));
    expect(onLink).toHaveBeenCalledWith(postUrl);
  });

  it('names a reply’s own author on its button', () => {
    show(
      sticker({
        url: replyUrl,
        variant: 3,
        post: { name: 'carol', text: 'Same here', reply: true },
      }),
      { interactive: true, onLink: vi.fn() }
    );
    expect(
      screen.getByRole('button', { name: 'Open reply by carol' })
    ).toBeInTheDocument();
  });

  it('falls back to the postcard for a look it does not know', () => {
    const { container } = show(sticker({ variant: 7 }));
    expect(
      container.querySelector('[data-post-card="postcard"]')
    ).not.toBeNull();
  });
});
