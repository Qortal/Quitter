import { describe, expect, it } from 'vitest';
import {
  REV_IMAGE_DURATION_MS,
  REV_MAX_LAYERS,
  REV_MAX_TEXT_CHARS,
  REV_MAX_VIDEO_MS,
  REV_STAGE_HEIGHT,
  REV_STAGE_WIDTH,
} from '../../constants/revs';
import {
  REV_DEFAULT_BACKGROUND,
  REV_POST_IMAGE_MAX_BYTES,
  REV_POST_TEXT_CHARS,
  REV_TEXT_DEFAULT_SIZE,
  REV_TEXT_MAX_SIZE,
  cleanRevText,
  extractRevHashtags,
  extractRevMentions,
  isRevLikeEmoji,
  isRevPostImage,
  isRevPostTime,
  nextStickerVariant,
  normalizeRevDocument,
  normalizeRevLayers,
  normalizeRotation,
  normalizeTransform,
  stickerVariantCount,
  type RevLinkLayer,
} from '../../utils/revLayers';

function photoRev(overrides: Record<string, unknown> = {}) {
  return {
    version: 1,
    name: 'alice',
    createdAt: 1_700_000_000_000,
    media: {
      type: 'image',
      service: 'IMAGE',
      identifier: 'abc-REV-uid_m',
      mimeType: 'image/webp',
      width: 1080,
      height: 1920,
    },
    poster: {
      service: 'IMAGE',
      identifier: 'abc-REV-uid_p',
      width: 360,
      height: 640,
    },
    frame: {
      background: 'blur',
      media: { x: 540, y: 960, scale: 1, rotation: 0 },
    },
    durationMs: 6000,
    layers: [],
    mentions: [],
    ...overrides,
  };
}

function textLayer(overrides: Record<string, unknown> = {}) {
  return {
    id: 'caption',
    type: 'text',
    z: 1,
    x: 540,
    y: 700,
    scale: 1,
    rotation: 0,
    text: 'Hello Qortal',
    style: 'strong',
    color: '#5eb049',
    background: 'solid',
    align: 'left',
    size: 90,
    ...overrides,
  };
}

describe('isRevLikeEmoji', () => {
  it('takes one emoji, joined ones and flags included', () => {
    for (const emoji of ['❤️', '🔥', '👍🏽', '👨‍👩‍👧', '🇸🇰', '1️⃣']) {
      expect(isRevLikeEmoji(emoji)).toBe(true);
    }
  });

  it('refuses words, several emoji, and anything else', () => {
    for (const value of ['', 'ok', '🔥🔥', '🔥 ', 'x🔥', null, 7, {}]) {
      expect(isRevLikeEmoji(value)).toBe(false);
    }
  });
});

describe('what a photo Rev holds in its picture', () => {
  const emoji = {
    id: 'face',
    type: 'emoji',
    emoji: '😌',
    z: 2,
    x: 600,
    y: 700,
    scale: 1,
    rotation: 0,
  };

  it('keeps the emoji and drawing it says are in the photo', () => {
    const rev = normalizeRevDocument(
      photoRev({
        layers: [textLayer(), emoji],
        drawing: {
          service: 'IMAGE',
          identifier: 'r_d',
          width: 1080,
          height: 1920,
        },
        baked: { layers: ['face', 'face'], drawing: true },
      }),
      'alice'
    );
    expect(rev?.baked).toEqual({ layers: ['face'], drawing: true });
  });

  it('drops what can’t be in it: captions, missing layers, a drawing it hasn’t', () => {
    const rev = normalizeRevDocument(
      photoRev({
        layers: [textLayer(), emoji],
        baked: { layers: ['caption', 'gone', 7], drawing: true },
      }),
      'alice'
    );
    expect(rev).not.toHaveProperty('baked');
  });

  it('is never on a video Rev', () => {
    const rev = normalizeRevDocument(
      {
        ...photoRev({ layers: [emoji], baked: { layers: ['face'] } }),
        media: {
          type: 'video',
          service: 'VIDEO',
          identifier: 'r_m',
          mimeType: 'video/mp4',
          width: 720,
          height: 1280,
          durationMs: 5000,
        },
      },
      'alice'
    );
    expect(rev).not.toHaveProperty('baked');
  });
});

describe('normalizeRevDocument', () => {
  it('keeps a well formed photo Rev as it is', () => {
    const rev = photoRev({ layers: [textLayer()], mentions: ['bob'] });
    expect(normalizeRevDocument(rev, 'alice')).toEqual(rev);
  });

  it('keeps a video Rev and plays it for the length of the video', () => {
    const rev = normalizeRevDocument(
      photoRev({
        media: {
          type: 'video',
          service: 'VIDEO',
          identifier: 'abc-REV-uid_m',
          mimeType: 'video/mp4',
          width: 720,
          height: 1280,
          durationMs: 42_000,
        },
        durationMs: 999,
      }),
      'alice'
    );
    expect(rev?.media.durationMs).toBe(42_000);
    expect(rev?.durationMs).toBe(42_000);
  });

  it('reads a Quick Rev from Q-Tube as a Rev of its own, so it can be edited', () => {
    // As Q-Tube's Quick Rev writes it: one video with a caption.
    const id = 'MhNiRYdzkaP9dz-03RRBX-XrFXaYetyErMdF-a1B2c3D4e5F6g7H-v1';
    const quick = {
      version: 1,
      name: 'alice',
      createdAt: 1_797_000_000_000,
      media: {
        type: 'video',
        service: 'VIDEO',
        identifier: `${id}_m`,
        mimeType: 'video/mp4',
        width: 1080,
        height: 1920,
        durationMs: 15_000,
      },
      poster: {
        service: 'IMAGE',
        identifier: `${id}_p`,
        width: 360,
        height: 640,
      },
      frame: { x: 0, y: 0, scale: 1, rotation: 0 },
      durationMs: 15_000,
      layers: [
        {
          id: 'tmabc1',
          z: 1,
          x: 540,
          y: 1380,
          scale: 1,
          rotation: 0,
          type: 'text',
          text: 'From Q-Tube #revs',
          style: 'classic',
          color: '#ffffff',
          background: 'soft',
          align: 'center',
          size: 64,
        },
      ],
      mentions: [],
    };
    const rev = normalizeRevDocument(quick, 'alice', id);
    expect(rev?.media).toMatchObject({ type: 'video', durationMs: 15_000 });
    expect(rev?.poster.identifier).toBe(`${id}_p`);
    expect(rev?.layers).toHaveLength(1);
    expect(rev?.layers[0]).toMatchObject({
      type: 'text',
      text: 'From Q-Tube #revs',
    });
  });

  it('refuses a document that is not a Rev this version understands', () => {
    expect(normalizeRevDocument(null)).toBeNull();
    expect(normalizeRevDocument('rev')).toBeNull();
    expect(normalizeRevDocument(photoRev({ version: 2 }))).toBeNull();
    expect(normalizeRevDocument(photoRev({ name: '' }))).toBeNull();
    expect(normalizeRevDocument(photoRev({ poster: null }))).toBeNull();
  });

  it('keeps the emoji the poster chose for likes, and only an emoji', () => {
    expect(
      normalizeRevDocument(photoRev({ likeEmoji: '🔥' }), 'alice')?.likeEmoji
    ).toBe('🔥');
    for (const likeEmoji of ['like', '🔥🔥', 'a🔥', '', 42, '<b>🔥</b>']) {
      expect(
        normalizeRevDocument(photoRev({ likeEmoji }), 'alice')
      ).not.toHaveProperty('likeEmoji');
    }
    // A Rev without one keeps the heart.
    expect(normalizeRevDocument(photoRev(), 'alice')).not.toHaveProperty(
      'likeEmoji'
    );
  });

  it('refuses a document published under someone else’s name', () => {
    expect(normalizeRevDocument(photoRev(), 'mallory')).toBeNull();
  });

  it('refuses media whose service does not match its type', () => {
    const rev = photoRev();
    expect(
      normalizeRevDocument({
        ...rev,
        media: { ...rev.media, service: 'VIDEO' },
      })
    ).toBeNull();
    expect(
      normalizeRevDocument({
        ...rev,
        media: { ...rev.media, type: 'audio', service: 'AUDIO' },
      })
    ).toBeNull();
  });

  it('refuses identifiers that could point outside a QDN resource path', () => {
    const rev = photoRev();
    for (const identifier of ['../settings', 'a/b', '', 'x'.repeat(65)]) {
      expect(
        normalizeRevDocument({
          ...rev,
          media: { ...rev.media, identifier },
        })
      ).toBeNull();
    }
  });

  it('keeps a three-minute video Rev', () => {
    const rev = normalizeRevDocument(
      photoRev({
        media: {
          type: 'video',
          service: 'VIDEO',
          identifier: 'abc-REV-uid_m',
          mimeType: 'video/mp4',
          width: 720,
          height: 1280,
          durationMs: 180_000,
        },
      })
    );
    expect(rev?.media.durationMs).toBe(180_000);
  });

  it('refuses a video longer than three minutes', () => {
    const rev = photoRev({
      media: {
        type: 'video',
        service: 'VIDEO',
        identifier: 'abc-REV-uid_m',
        mimeType: 'video/mp4',
        width: 720,
        height: 1280,
        durationMs: REV_MAX_VIDEO_MS + 5_000,
      },
    });
    expect(normalizeRevDocument(rev)).toBeNull();
  });

  it('falls back to safe values for a photo Rev’s timing, frame, and mime', () => {
    const rev = normalizeRevDocument(
      photoRev({
        durationMs: 'forever',
        frame: { background: 'url(javascript:alert(1))', media: { scale: 99 } },
        media: {
          type: 'image',
          service: 'IMAGE',
          identifier: 'abc-REV-uid_m',
          mimeType: 'text/html',
          width: 1080,
          height: 1920,
        },
      })
    );
    expect(rev?.durationMs).toBe(REV_IMAGE_DURATION_MS);
    expect(rev?.frame.background).toBe(REV_DEFAULT_BACKGROUND);
    expect(rev?.frame.media.scale).toBe(8);
    expect(rev?.media.mimeType).toBe('image/jpeg');
  });

  it('keeps only valid, distinct mention names', () => {
    const rev = normalizeRevDocument(
      photoRev({
        mentions: ['bob', 'Bob', ' carol', 'dave<script>', 42, 'Q Name'],
      })
    );
    expect(rev?.mentions).toEqual(['bob', 'Q Name']);
  });
});

describe('normalizeRevLayers', () => {
  it('drops layers this version cannot draw', () => {
    expect(
      normalizeRevLayers([
        { type: 'sticker', id: 'x' },
        'text',
        null,
        textLayer({ id: 'keep' }),
      ]).map((layer) => layer.id)
    ).toEqual(['keep']);
  });

  it('drops empty captions', () => {
    expect(normalizeRevLayers([textLayer({ text: '   ' })])).toEqual([]);
  });

  it('keeps a highlight colour only when it is a plain hex colour', () => {
    const [kept, dropped] = normalizeRevLayers([
      textLayer({ id: 'a', backgroundColor: '#1d9bf0' }),
      textLayer({ id: 'b', backgroundColor: 'url(javascript:x)' }),
    ]);
    expect(kept).toMatchObject({ backgroundColor: '#1d9bf0' });
    expect(dropped).not.toHaveProperty('backgroundColor');
  });

  it('clamps sizes and positions, and replaces unknown styles', () => {
    const [layer] = normalizeRevLayers([
      textLayer({
        id: 'not an id!',
        x: 99_999,
        y: -99_999,
        scale: 0,
        rotation: 540,
        size: 10_000,
        style: 'comic',
        color: 'red',
        background: 'glitter',
        align: 'justify',
      }),
    ]);
    expect(layer).toMatchObject({
      id: 'layer-0',
      x: REV_STAGE_WIDTH * 2,
      y: -REV_STAGE_HEIGHT,
      scale: 0.2,
      rotation: -180,
      size: REV_TEXT_MAX_SIZE,
      style: 'classic',
      color: '#ffffff',
      background: 'none',
      align: 'center',
    });
  });

  it('uses the default text size when none is given', () => {
    const [layer] = normalizeRevLayers([textLayer({ size: undefined })]);
    expect(layer.size).toBe(REV_TEXT_DEFAULT_SIZE);
  });

  it('paints layers in z order, keeping the original order for ties', () => {
    const layers = normalizeRevLayers([
      textLayer({ id: 'top', z: 5 }),
      textLayer({ id: 'first', z: 1 }),
      textLayer({ id: 'second', z: 1 }),
    ]);
    expect(layers.map((layer) => layer.id)).toEqual(['first', 'second', 'top']);
  });

  it('reads no more than the layer limit', () => {
    const many = Array.from({ length: REV_MAX_LAYERS + 10 }, (_, index) =>
      textLayer({ id: `l${index}`, z: index })
    );
    expect(normalizeRevLayers(many)).toHaveLength(REV_MAX_LAYERS);
  });
});

describe('cleanRevText', () => {
  it('keeps line breaks and drops control and direction characters', () => {
    expect(cleanRevText('  one\r\ntwo\u0007\u202ethree  ')).toBe(
      'one\ntwothree'
    );
  });

  it('cuts text to the caption limit', () => {
    expect(cleanRevText('x'.repeat(REV_MAX_TEXT_CHARS + 50))).toHaveLength(
      REV_MAX_TEXT_CHARS
    );
  });

  it('turns anything that is not text into an empty caption', () => {
    expect(cleanRevText(42)).toBe('');
  });
});

describe('transforms', () => {
  it('turns any angle into one from -180 up to 180 degrees', () => {
    expect(normalizeRotation(270)).toBe(-90);
    expect(normalizeRotation(-190)).toBe(170);
    expect(normalizeRotation(360)).toBe(0);
    expect(normalizeRotation(Number.NaN)).toBe(0);
  });

  it('centres a missing transform on the stage', () => {
    expect(normalizeTransform(undefined)).toEqual({
      x: REV_STAGE_WIDTH / 2,
      y: REV_STAGE_HEIGHT / 2,
      scale: 1,
      rotation: 0,
    });
  });
});

describe('extractRevHashtags', () => {
  it('finds #tags starting a word in captions, once each, in order', () => {
    expect(
      extractRevHashtags([
        { type: 'text', text: '#Sunset at the\n#beach' },
        { type: 'text', text: 'more #sunset and issue#5' },
        { type: 'mention', text: '#notacaption' },
      ])
    ).toEqual(['#Sunset', '#beach']);
  });
});

describe('extractRevMentions', () => {
  it('finds both mention forms once each, in order', () => {
    expect(
      extractRevMentions([
        { text: '@bob look at this' },
        { text: 'with @{Q Name} and @bob again' },
      ])
    ).toEqual(['bob', 'Q Name']);
  });

  it('ignores an @ inside a word, such as an email address', () => {
    expect(extractRevMentions([{ text: 'mail me@example.com' }])).toEqual([]);
  });
});

describe('sticker layers', () => {
  const base = { id: 's', z: 1, x: 540, y: 960, scale: 1, rotation: 0 };

  it('keeps mention stickers with a real name', () => {
    const [layer] = normalizeRevLayers([
      { ...base, type: 'mention', name: 'Q Name', variant: 2 },
      { ...base, id: 'bad', type: 'mention', name: '<script>' },
    ]);
    expect(layer).toMatchObject({
      type: 'mention',
      name: 'Q Name',
      variant: 2,
    });
    expect(
      normalizeRevLayers([{ ...base, type: 'mention', name: '' }])
    ).toEqual([]);
  });

  it('keeps only qortal:// and https:// links', () => {
    const layers = normalizeRevLayers([
      { ...base, id: 'a', type: 'link', url: 'qortal://APP/Q-Tube/video/a/b' },
      { ...base, id: 'b', type: 'link', url: 'https://qortal.org' },
      { ...base, id: 'c', type: 'link', url: 'javascript:alert(1)' },
      { ...base, id: 'd', type: 'link', url: 'http://insecure.example' },
      { ...base, id: 'e', type: 'link', url: 'https://bad.example/"onerror' },
    ]);
    expect(layers.map((layer) => layer.id)).toEqual(['a', 'b']);
  });

  it('keeps emoji, not words dressed up as emoji', () => {
    const layers = normalizeRevLayers([
      { ...base, id: 'a', type: 'emoji', emoji: '🔥' },
      { ...base, id: 'b', type: 'emoji', emoji: '🇸🇰' },
      { ...base, id: 'c', type: 'emoji', emoji: 'hello' },
      { ...base, id: 'd', type: 'emoji', emoji: '🔥'.repeat(20) },
    ]);
    expect(layers.map((layer) => layer.id)).toEqual(['a', 'b']);
  });

  it('keeps GIFs only from the GIFs library', () => {
    const layers = normalizeRevLayers([
      {
        ...base,
        id: 'a',
        type: 'gif',
        gif: { name: 'GIFs', identifier: 'gif-abc123' },
      },
      {
        ...base,
        id: 'b',
        type: 'gif',
        gif: { name: 'mallory', identifier: 'qtube_vid_x' },
      },
    ]);
    expect(layers.map((layer) => layer.id)).toEqual(['a']);
  });

  it('keeps one poll with 2 to 4 choices', () => {
    const layers = normalizeRevLayers([
      {
        ...base,
        id: 'p1',
        type: 'poll',
        question: 'Coffee or tea?',
        options: [
          { id: 'c', text: 'Coffee' },
          { id: 'c', text: 'Tea' },
          { id: 'x', text: '   ' },
        ],
      },
      {
        ...base,
        id: 'p2',
        type: 'poll',
        question: 'Second poll',
        options: [
          { id: 'a', text: 'A' },
          { id: 'b', text: 'B' },
        ],
      },
      {
        ...base,
        id: 'p3',
        type: 'poll',
        options: [{ id: 'a', text: 'Only one' }],
      },
    ]);
    expect(layers).toHaveLength(1);
    expect(layers[0]).toMatchObject({
      id: 'p1',
      question: 'Coffee or tea?',
      options: [
        { id: 'c', text: 'Coffee' },
        { id: 'o1', text: 'Tea' },
      ],
    });
  });

  it('keeps a drawing reference on the document', () => {
    const rev = normalizeRevDocument(
      photoRev({
        drawing: {
          service: 'IMAGE',
          identifier: 'abc-REV-uid_d',
          width: 1080,
          height: 1920,
        },
      })
    );
    expect(rev?.drawing?.identifier).toBe('abc-REV-uid_d');
    expect(normalizeRevDocument(photoRev({ drawing: 'nope' }))?.drawing).toBe(
      undefined
    );
  });

  it('counts mention stickers as mentions', () => {
    expect(
      extractRevMentions([
        { type: 'text', text: 'hi @ann' },
        { type: 'mention', name: 'Bob Smith' },
      ])
    ).toEqual(['ann', 'Bob Smith']);
  });
});

describe('post cards', () => {
  const base = { id: 's', z: 1, x: 540, y: 960, scale: 1, rotation: 0 };
  const postUrl = 'qortal://APP/Torq/post/bob/post-1';
  const replyUrl = 'qortal://APP/Torq/post/bob/post-1/reply/reply-9';
  // A real 1×1 WebP.
  const pixel =
    'data:image/webp;base64,UklGRhoAAABXRUJQVlA4TA0AAAAvAAAAEAcQERGIiP4HAA==';
  const snapshot = {
    name: 'bob',
    text: 'Morning on Qortal',
    at: 1_760_000_000_000.4,
    image: pixel,
  };

  function linkWith(url: string, post: unknown, variant = 0) {
    const [layer] = normalizeRevLayers([
      { ...base, type: 'link', url, variant, post },
    ]);
    return layer as RevLinkLayer;
  }

  it('keeps the card a Torq post link carries', () => {
    expect(linkWith(postUrl, snapshot)).toMatchObject({
      type: 'link',
      url: postUrl,
      post: {
        name: 'bob',
        text: 'Morning on Qortal',
        at: 1_760_000_000_000,
        image: pixel,
      },
    });
    expect(
      linkWith(replyUrl, { name: 'carol', text: 'Same!', reply: true }).post
    ).toEqual({ name: 'carol', text: 'Same!', reply: true });
  });

  it('keeps older link stickers, without a card, as they were', () => {
    const layer = linkWith(postUrl, undefined);
    expect(layer.url).toBe(postUrl);
    expect(layer).not.toHaveProperty('post');
  });

  it('keeps a card only on a Torq post link', () => {
    const layer = linkWith('qortal://APP/Q-Share', snapshot);
    expect(layer.url).toBe('qortal://APP/Q-Share');
    expect(layer).not.toHaveProperty('post');
  });

  it('refuses a card putting words in someone else’s name', () => {
    expect(linkWith(postUrl, { ...snapshot, name: 'mallory' }).post).toBe(
      undefined
    );
    // A reply link names the post it answers, so its reply may be anyone's.
    expect(linkWith(replyUrl, { ...snapshot, name: 'carol' }).post?.name).toBe(
      'carol'
    );
  });

  it('drops a malformed card and keeps the link', () => {
    const bad: unknown[] = [
      'bob',
      { ...snapshot, name: '<b>bob</b>' },
      { ...snapshot, name: undefined },
      { ...snapshot, text: 42 },
      { ...snapshot, reply: 'yes' },
      { ...snapshot, locked: 1 },
      { ...snapshot, image: 'https://example.com/a.webp' },
      { ...snapshot, image: 'data:image/svg+xml;base64,PHN2Zz4=' },
      { ...snapshot, image: 'data:image/webp;base64,not base64!' },
      { ...snapshot, image: 'data:image/png;base64,abc' },
    ];
    for (const post of bad) {
      const layer = linkWith(postUrl, post);
      expect(layer.url).toBe(postUrl);
      expect(layer.post).toBe(undefined);
    }
  });

  it('drops only a time a date can’t show, keeping the card', () => {
    for (const at of [Number.NaN, -5, 0, 1e20, '2026-10-07']) {
      expect(linkWith(postUrl, { ...snapshot, at }).post).toEqual({
        name: 'bob',
        text: 'Morning on Qortal',
        image: pixel,
      });
    }
    expect(isRevPostTime(8.64e15)).toBe(true);
    expect(isRevPostTime(8.64e15 + 1)).toBe(false);
  });

  it('cleans the words and keeps them short', () => {
    const layer = linkWith(postUrl, {
      name: 'bob',
      text: `  hi\u202e there\u0007 ${'word '.repeat(200)}`,
    });
    expect(layer.post?.text.startsWith('hi there ')).toBe(true);
    expect(Array.from(layer.post!.text)).toHaveLength(REV_POST_TEXT_CHARS);
  });

  it('keeps no words or picture from a subscribers-only post', () => {
    expect(linkWith(postUrl, { ...snapshot, locked: true }).post).toEqual({
      name: 'bob',
      text: '',
      at: 1_760_000_000_000,
      locked: true,
    });
  });

  it('gives a post card four looks and other stickers three', () => {
    expect(linkWith(postUrl, undefined, 3).variant).toBe(3);
    expect(linkWith(postUrl, undefined, 9).variant).toBe(3);
    expect(linkWith('https://qortal.org', undefined, 3).variant).toBe(2);
    const [mention] = normalizeRevLayers([
      { ...base, type: 'mention', name: 'bob', variant: 3 },
    ]);
    expect(mention).toMatchObject({ variant: 2 });

    const post = { type: 'link', url: replyUrl };
    expect(stickerVariantCount(post)).toBe(4);
    expect(nextStickerVariant({ ...post, variant: 2 })).toBe(3);
    expect(nextStickerVariant({ ...post, variant: 3 })).toBe(0);
    const web = { type: 'link', url: 'https://qortal.org', variant: 2 };
    expect(stickerVariantCount(web)).toBe(3);
    expect(nextStickerVariant(web)).toBe(0);
    expect(nextStickerVariant({ type: 'poll', variant: 1 })).toBe(2);
  });

  it('takes pictures that are small base64 WebP, JPEG, or PNG', () => {
    const data = (chars: number, type = 'webp') =>
      `data:image/${type};base64,${'A'.repeat(chars)}`;
    // The cap in base64 characters: 4 for every 3 bytes.
    const capChars = (REV_POST_IMAGE_MAX_BYTES / 3) * 4;
    expect(isRevPostImage(pixel)).toBe(true);
    expect(isRevPostImage(data(8, 'jpeg'))).toBe(true);
    expect(isRevPostImage(data(8, 'png'))).toBe(true);
    expect(isRevPostImage(data(capChars))).toBe(true);
    expect(isRevPostImage(data(capChars + 4))).toBe(false);
    expect(isRevPostImage(data(8, 'gif'))).toBe(false);
    expect(isRevPostImage(data(7))).toBe(false);
    expect(isRevPostImage(`${data(8)}===`)).toBe(false);
    expect(isRevPostImage(data(0))).toBe(false);
    expect(isRevPostImage(null)).toBe(false);
  });

  it('keeps the card through the whole document', () => {
    const rev = normalizeRevDocument(
      photoRev({
        layers: [{ ...base, type: 'link', url: postUrl, post: snapshot }],
      })
    );
    expect((rev?.layers[0] as RevLinkLayer).post?.text).toBe(
      'Morning on Qortal'
    );
  });
});
