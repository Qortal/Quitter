import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('qapp-core', () => ({
  objectToBase64: vi.fn(),
  EnumCollisionStrength: { HIGH: 14, LOW: 8 },
  QortalMetadata: {},
}));

vi.mock('../../utils/revMedia', () => ({
  loadImage: vi.fn(),
  encodeCanvas: vi.fn(),
}));

import {
  REV_POST_IMAGE_MAX_BYTES,
  normalizeRevLayers,
  type RevLinkLayer,
} from '../../utils/revLayers';
import { encodeCanvas, loadImage } from '../../utils/revMedia';
import {
  clipPostText,
  loadRevPostCard,
  peekRevPostCard,
  resetRevPostCards,
  revPostPath,
} from '../../utils/revPostCard';

const qortalRequest = vi.fn();
const drawn: Array<[number, number]> = [];
const context = {
  fillStyle: '',
  fillRect: vi.fn(),
  drawImage: vi.fn((_image: unknown, _x, _y, width: number, height: number) =>
    drawn.push([width, height])
  ),
};

const postUrl = 'qortal://APP/Torq/post/bob/post-1';
const replyUrl = 'qortal://APP/Torq/post/bob/post-1/reply/reply-9';
const at = 1_760_000_000_000;

/** Answers Hub's requests from a table of documents and search results. */
function serve(
  documents: Record<string, unknown>,
  search: unknown[] = []
): void {
  qortalRequest.mockImplementation(async (request) => {
    if (request.action === 'SEARCH_QDN_RESOURCES') return search;
    if (request.action === 'FETCH_QDN_RESOURCE') {
      const key = `${request.name}/${request.identifier}`;
      if (key in documents) return documents[key];
      throw new Error('Not found');
    }
    throw new Error(`Unexpected ${request.action}`);
  });
}

function picture(width: number, height: number) {
  vi.mocked(loadImage).mockResolvedValue({
    naturalWidth: width,
    naturalHeight: height,
  } as HTMLImageElement);
}

function encodedAs(...sizes: number[]) {
  for (const size of sizes) {
    vi.mocked(encodeCanvas).mockResolvedValueOnce(
      new Blob(['x'.repeat(size)], { type: 'image/webp' })
    );
  }
}

describe('revPostCard', () => {
  beforeEach(() => {
    resetRevPostCards();
    qortalRequest.mockReset();
    vi.mocked(loadImage).mockReset();
    vi.mocked(encodeCanvas).mockReset();
    drawn.length = 0;
    vi.stubGlobal('qortalRequest', qortalRequest);
    vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue(
      context as unknown as CanvasRenderingContext2D
    );
  });

  afterEach(() => {
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
  });

  it('opens a post, or a reply in its thread, in Torq', () => {
    expect(revPostPath({ name: 'Bob Smith', identifier: 'post-1' })).toBe(
      '/post/Bob%20Smith/post-1'
    );
    expect(
      revPostPath({ name: 'bob', identifier: 'post-1', focusId: 'reply-9' })
    ).toBe('/post/bob/post-1/reply/reply-9');
    expect(
      revPostPath({ name: 'bob', identifier: 'post-1', focusId: 'post-1' })
    ).toBe('/post/bob/post-1');
  });

  it('cuts long text on a word', () => {
    expect(clipPostText('Short and sweet', 20)).toBe('Short and sweet');
    expect(clipPostText('The quick brown fox jumps over', 20)).toBe(
      'The quick brown fox…'
    );
    expect(clipPostText('a'.repeat(30), 20)).toBe(`${'a'.repeat(19)}…`);
  });

  it('makes a card from a post: its words and a small first photo', async () => {
    serve({
      'bob/post-1': {
        name: 'bob',
        timestamp: at,
        text: 'Hello @{Bob Smith}\n\nqortal://APP/Torq/post/alice/abc',
        images: [{ src: '/9j/4AAQSkZJRg' }],
      },
    });
    picture(1200, 800);
    encodedAs(100);

    const card = await loadRevPostCard(postUrl);

    expect(card).toEqual({
      name: 'bob',
      at,
      text: 'Hello @Bob Smith',
      image: expect.stringMatching(/^data:image\/webp;base64,eHh4/),
    });
    expect(loadImage).toHaveBeenCalledWith(
      'data:image/jpeg;base64,/9j/4AAQSkZJRg'
    );
    expect(drawn).toEqual([[480, 320]]);
    expect(peekRevPostCard(postUrl)).toEqual(card);
  });

  it('shrinks the picture until it fits the size cap', async () => {
    serve({
      'bob/post-1': {
        name: 'bob',
        timestamp: at,
        text: 'Big',
        images: ['/9j/x'],
      },
    });
    picture(800, 1600);
    encodedAs(REV_POST_IMAGE_MAX_BYTES + 1, REV_POST_IMAGE_MAX_BYTES + 1, 900);

    const card = await loadRevPostCard(postUrl);

    expect(card?.image).toMatch(/^data:image\/webp;base64,/);
    expect(drawn).toEqual([
      [240, 480],
      [200, 400],
      [160, 320],
    ]);
  });

  it('uses a linked QDN picture, and drops its link from the words', async () => {
    serve({
      'bob/post-1': {
        name: 'bob',
        timestamp: at,
        text: 'Meme time qortal://use-embed/IMAGE?name=memer&identifier=meme-1',
      },
    });
    picture(500, 500);
    encodedAs(100);

    const card = await loadRevPostCard(postUrl);

    expect(card?.text).toBe('Meme time');
    expect(loadImage).toHaveBeenCalledWith('/arbitrary/IMAGE/memer/meme-1');
  });

  it('falls back to a posted video’s poster', async () => {
    const poster = 'data:image/jpeg;base64,/9j/poster';
    serve({
      'bob/post-1': {
        name: 'bob',
        timestamp: at,
        text: 'Watch this',
        videos: [
          { name: 'bob', identifier: 'vid_metadata', service: 'DOCUMENT' },
        ],
      },
      'bob/vid_metadata': { title: 'Clip', videoImage: poster },
    });
    picture(1280, 720);
    encodedAs(100);

    const card = await loadRevPostCard(postUrl);

    expect(loadImage).toHaveBeenCalledWith(poster);
    expect(card?.image).toMatch(/^data:image\/webp;base64,/);
  });

  it('reads rich text as plain words', async () => {
    serve({
      'bob/post-1': {
        name: 'bob',
        timestamp: at,
        text: 'Hello world',
        richText: '<p>Hello <strong>bold</strong> world</p>',
      },
    });

    expect((await loadRevPostCard(postUrl))?.text).toBe('Hello bold world');
  });

  it('keeps going without a picture that will not load', async () => {
    serve({
      'bob/post-1': {
        name: 'bob',
        timestamp: at,
        text: 'Hi',
        images: ['/9j/x'],
      },
    });
    vi.mocked(loadImage).mockRejectedValue(new Error('Broken'));

    expect(await loadRevPostCard(postUrl)).toEqual({
      name: 'bob',
      at,
      text: 'Hi',
    });
  });

  it('leaves out a time no date can show, and the card still checks', async () => {
    serve({ 'bob/post-1': { name: 'bob', timestamp: 1e20, text: 'Hi' } });

    const card = await loadRevPostCard(postUrl);

    expect(card).toEqual({ name: 'bob', text: 'Hi' });
    const [layer] = normalizeRevLayers([
      {
        id: 's',
        type: 'link',
        url: postUrl,
        variant: 0,
        z: 1,
        x: 540,
        y: 960,
        scale: 1,
        rotation: 0,
        post: card,
      },
    ]);
    expect((layer as RevLinkLayer).post).toEqual(card);
  });

  it('finds a reply’s author, the first to publish it', async () => {
    serve(
      {
        'carol/reply-9': {
          name: 'carol',
          timestamp: at,
          text: 'Same here',
          location: { name: 'bob', identifier: 'post-1', service: 'DOCUMENT' },
        },
      },
      [
        { name: 'mallory', identifier: 'reply-9', created: 200 },
        { name: 'carol', identifier: 'reply-9', created: 100 },
        { name: 'dave', identifier: 'reply-9-other', created: 50 },
      ]
    );

    expect(await loadRevPostCard(replyUrl)).toEqual({
      name: 'carol',
      at,
      text: 'Same here',
      reply: true,
    });
    expect(qortalRequest).toHaveBeenCalledWith(
      expect.objectContaining({
        action: 'SEARCH_QDN_RESOURCES',
        identifier: 'reply-9',
        prefix: true,
      })
    );
  });

  it('keeps nothing of a subscribers-only post but who wrote it', async () => {
    serve({
      'bob/post-1': {
        name: 'bob',
        timestamp: at,
        text: '',
        groupId: 7,
        encryptedContent: 'c2VjcmV0',
        images: ['/9j/x'],
      },
    });

    expect(await loadRevPostCard(postUrl)).toEqual({
      name: 'bob',
      at,
      text: '',
      locked: true,
    });
    expect(loadImage).not.toHaveBeenCalled();
  });

  it('loads a card once, but tries a missing post again', async () => {
    serve({ 'bob/post-1': { name: 'bob', timestamp: at, text: 'Once' } });
    await loadRevPostCard(postUrl);
    await loadRevPostCard(postUrl);
    expect(qortalRequest).toHaveBeenCalledTimes(1);

    serve({});
    vi.spyOn(console, 'error').mockImplementation(() => undefined);
    expect(await loadRevPostCard('qortal://APP/Torq/post/ann/gone')).toBe(null);
    expect(await loadRevPostCard('qortal://APP/Torq/post/ann/gone')).toBe(null);
    expect(qortalRequest).toHaveBeenCalledTimes(3);
    expect(await loadRevPostCard('https://qortal.org')).toBe(null);
  });
});
