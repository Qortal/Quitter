import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  ON_CHAIN_MAX_BYTES,
  onChainFontSize,
  postBodyBytes,
  postBodyFitsOnChain,
  postStoredOnChain,
  publishedPostText,
  textMayFitOnChain,
  textPostBody,
  type TextPostInput,
} from '../../utils/onChainText';
import { publishPost, publishReply } from '../../utils/postQdn';
import { applyQuitterCompatText } from '../../utils/quitterCompat';

vi.mock('qapp-core', () => ({
  // Emoji and other alphabets are past what btoa takes on its own.
  objectToBase64: async (value: unknown) =>
    btoa(
      String.fromCharCode(...new TextEncoder().encode(JSON.stringify(value)))
    ),
  EnumCollisionStrength: { HIGH: 14 },
  QortalMetadata: {},
}));

const bytesOf = (value: string) => new TextEncoder().encode(value).length;

/** A Torq identifier: 14, 6, 14 and 15 characters, then the version. */
const PARENT_ID = `${'a'.repeat(14)}-${'b'.repeat(6)}-${'c'.repeat(14)}-${'d'.repeat(15)}-v1`;

/** `{"text":"","timestamp":1765000000000,"name":"alice"}` */
const POST_OVERHEAD = 52;
/** What a reply to bob's post adds: its `location`. */
const REPLY_OVERHEAD = bytesOf(
  `,"location":{"name":"bob","identifier":"${PARENT_ID}","service":"DOCUMENT"}`
);

const post = (text: string, extra: Partial<TextPostInput> = {}) => ({
  text,
  name: 'alice',
  ...extra,
});

describe('the body of a post of words alone', () => {
  it('is the JSON publishPost writes: text, timestamp and name', () => {
    expect(JSON.stringify(textPostBody(post('')))).toBe(
      '{"text":"","timestamp":1765000000000,"name":"alice"}'
    );
    expect(postBodyBytes(post(''))).toBe(POST_OVERHEAD);
  });

  it('fits with ASCII words up to the last byte, not one past it', () => {
    const room = ON_CHAIN_MAX_BYTES - POST_OVERHEAD;
    expect(room).toBe(187);

    expect(postBodyBytes(post('a'.repeat(room)))).toBe(239);
    expect(postBodyFitsOnChain(post('a'.repeat(room)))).toBe(true);

    expect(postBodyBytes(post('a'.repeat(room + 1)))).toBe(240);
    expect(postBodyFitsOnChain(post('a'.repeat(room + 1)))).toBe(false);
  });

  it('counts bytes, not characters', () => {
    const room = ON_CHAIN_MAX_BYTES - POST_OVERHEAD;
    // é takes 2 bytes: 94 of them are 188 bytes, one more than there is room for.
    expect(postBodyFitsOnChain(post('é'.repeat(93)))).toBe(true);
    expect(postBodyFitsOnChain(post('é'.repeat(94)))).toBe(false);
    // Each emoji takes 4 bytes.
    expect(postBodyBytes(post('😀'.repeat(46)))).toBe(POST_OVERHEAD + 184);
    expect(postBodyFitsOnChain(post('😀'.repeat(46)))).toBe(true);
    expect(postBodyFitsOnChain(post('😀'.repeat(47)))).toBe(false);
    // 3 bytes each, so 62 of them fit where 187 letters a would.
    expect(postBodyFitsOnChain(post('日'.repeat(62)))).toBe(true);
    expect(postBodyFitsOnChain(post('日'.repeat(63)))).toBe(false);
    expect('日'.repeat(63).length).toBeLessThan(room);
  });

  it('counts JSON escapes: a quote or a line break takes 2 bytes', () => {
    expect(postBodyBytes(post('"'))).toBe(POST_OVERHEAD + 2);
    expect(postBodyBytes(post('a\nb'))).toBe(POST_OVERHEAD + 4);
    expect(postBodyBytes(post('a\\b'))).toBe(POST_OVERHEAD + 4);
  });

  it('counts the words as published: trimmed, with runs of spaces and blank lines tidied', () => {
    expect(publishedPostText('  Hello   world \n\n\n\nbye  ')).toBe(
      'Hello world \n\nbye'
    );
    const room = ON_CHAIN_MAX_BYTES - POST_OVERHEAD;
    const words = `${'a'.repeat(room)}\n\n\n   `;
    expect(postBodyFitsOnChain(post(words))).toBe(true);
    expect(textMayFitOnChain(words)).toBe(true);
    expect(textMayFitOnChain('a'.repeat(ON_CHAIN_MAX_BYTES + 1))).toBe(false);
  });

  it('gives a reply less room: its body names the post it answers', () => {
    const replyTo = { name: 'bob', identifier: PARENT_ID };
    expect(REPLY_OVERHEAD).toBe(118);
    expect(postBodyBytes(post('', { replyTo }))).toBe(
      POST_OVERHEAD + REPLY_OVERHEAD
    );
    expect(textPostBody(post('Hi', { replyTo })).location).toEqual({
      name: 'bob',
      identifier: PARENT_ID,
      service: 'DOCUMENT',
    });

    const room = ON_CHAIN_MAX_BYTES - POST_OVERHEAD - REPLY_OVERHEAD;
    expect(postBodyFitsOnChain(post('a'.repeat(room), { replyTo }))).toBe(true);
    expect(postBodyFitsOnChain(post('a'.repeat(room + 1), { replyTo }))).toBe(
      false
    );
    // The same words fit as a post.
    expect(postBodyFitsOnChain(post('a'.repeat(room + 1)))).toBe(true);
  });

  it('grows with formatting: richText holds the words again, with their tags', () => {
    const words = 'Hello world';
    const plain = postBodyBytes(post(words));
    const rich = postBodyBytes(post(words, { richText: '<b>Hello</b> world' }));
    expect(rich - plain).toBe(bytesOf(',"richText":"<b>Hello</b> world"'));

    // 120 letters fit as they are, but not in bold too.
    const long = 'a'.repeat(120);
    expect(postBodyFitsOnChain(post(long))).toBe(true);
    expect(
      postBodyFitsOnChain(post(long, { richText: `<b>${long}</b>` }))
    ).toBe(false);
  });

  it('leaves out HTML with no formatting, as publishing does', () => {
    expect(
      textPostBody(post('Hello', { richText: 'Hello' }))
    ).not.toHaveProperty('richText');
  });

  it('keeps a link left as text, as publishing does, only while the words hold it', () => {
    const link = 'qortal://APP/Q-Tube';
    expect(
      textPostBody(post(`See ${link}`, { plainLinks: [link] })).plainLinks
    ).toEqual([link]);
    expect(
      textPostBody(post('No link', { plainLinks: [link] }))
    ).not.toHaveProperty('plainLinks');
  });

  it('tidies the words as applyQuitterCompatText does for a post without media', () => {
    for (const text of [
      'Plain',
      '  spaced   out\t\twords  ',
      'one\n\n\n\n\ntwo',
      ' \n trailing \n\n',
    ]) {
      expect(publishedPostText(text)).toBe(
        applyQuitterCompatText({ text, name: 'alice', identifier: 'NEW_ID' })
      );
    }
  });
});

describe('the body as publishPost and publishReply write it', () => {
  beforeEach(() => {
    // Names a post mentions are looked up for their marks: none here.
    vi.stubGlobal(
      'fetch',
      vi.fn(async () => new Response('', { status: 404 }))
    );
  });

  afterEach(() => {
    vi.unstubAllGlobals();
  });

  /** Publishes `input` as Torq does and reads back the file it wrote. */
  async function publishAndRead(input: TextPostInput) {
    const publishMultipleResources = vi.fn(
      async (_resources: Array<{ identifier?: string; base64?: string }>) =>
        undefined
    );
    const shared = {
      text: input.text,
      richText: input.richText,
      plainLinks: input.plainLinks,
      layout: input.layout,
      media: [],
      identifierOperations: {
        buildIdentifier: async () => 'NEW_ID',
        hashString: async (value: string) => `hash-${value}`,
      },
      addNewResources: vi.fn(),
      userName: input.name,
      publishMultipleResources,
    };
    const identifier = input.replyTo
      ? await publishReply({
          ...shared,
          replyToPostIdentifier: input.replyTo.identifier,
          replyToPostName: input.replyTo.name,
        })
      : await publishPost({ ...shared, updateNewResources: vi.fn() });
    const resource = publishMultipleResources.mock.calls[0][0].find(
      (item) => item.identifier === identifier
    );
    const bytes = Uint8Array.from(atob(resource?.base64 || ''), (char) =>
      char.charCodeAt(0)
    );
    return {
      length: bytes.length,
      json: new TextDecoder().decode(bytes),
    };
  }

  const samples: Array<[string, Omit<TextPostInput, 'name'>]> = [
    ['plain words', { text: 'Hello Qortal' }],
    ['words to tidy', { text: '  Hello   world \n\n\n\nbye  ' }],
    ['other alphabets and emoji', { text: 'Ünïcödé ✓ 😀 日本語 مرحبا' }],
    ['quotes and backslashes', { text: 'He said "hi" \\ then left' }],
    [
      'formatting',
      { text: 'Hello world', richText: '<b>Hello</b> <i>world</i>' },
    ],
    [
      'a link left as text',
      {
        text: 'See qortal://APP/Q-Tube today',
        plainLinks: ['qortal://APP/Q-Tube'],
      },
    ],
  ];

  for (const [label, sample] of samples) {
    it(`matches a post with ${label}`, async () => {
      const input = { ...sample, name: 'alice' };
      const published = await publishAndRead(input);
      const { timestamp } = JSON.parse(published.json);
      expect(String(timestamp)).toHaveLength(13);
      expect(JSON.stringify(textPostBody({ ...input, timestamp }))).toBe(
        published.json
      );
      expect(postBodyBytes(input)).toBe(published.length);
    });

    it(`matches a reply with ${label}`, async () => {
      const input = {
        ...sample,
        name: 'alice',
        replyTo: { name: 'bob', identifier: PARENT_ID },
      };
      const published = await publishAndRead(input);
      const { timestamp } = JSON.parse(published.json);
      expect(JSON.stringify(textPostBody({ ...input, timestamp }))).toBe(
        published.json
      );
      expect(postBodyBytes(input)).toBe(published.length);
    });
  }
});

describe('a post in the feed stored on the chain', () => {
  const short = { text: 'Short and sweet', timestamp: 1, name: 'bob' };
  const long = { text: 'x'.repeat(400), timestamp: 1, name: 'bob' };

  it('is one its search row lists at 256 bytes or less', () => {
    expect(
      postStoredOnChain({ data: short, qortalMetadata: { size: 256 } })
    ).toBe(true);
    expect(
      postStoredOnChain({ data: short, qortalMetadata: { size: 272 } })
    ).toBe(false);
  });

  it('goes by its body when the row has no size', () => {
    expect(postStoredOnChain({ data: short, qortalMetadata: {} })).toBe(true);
    expect(postStoredOnChain({ data: long, qortalMetadata: {} })).toBe(false);
    expect(postStoredOnChain({ data: short })).toBe(true);
  });

  it('goes by the body shown when an edit made it longer than the size says', () => {
    expect(
      postStoredOnChain({ data: long, qortalMetadata: { size: 192 } })
    ).toBe(false);
  });

  it("measures a repost's original without the repost's link", () => {
    const repostMetadata = {
      originalPostName: 'bob',
      originalPostIdentifier: PARENT_ID,
      originalPostService: 'DOCUMENT',
    };
    const words = { ...short, text: 'a'.repeat(150), repostMetadata };
    expect(postStoredOnChain({ data: words, reposterName: 'carol' })).toBe(
      true
    );
    // Not shown as a repost: the link is in the body published.
    expect(postStoredOnChain({ data: words })).toBe(false);
  });

  it('is not a post without a body', () => {
    expect(
      postStoredOnChain({ data: null, qortalMetadata: { size: 100 } })
    ).toBe(false);
  });

  it('is not judged by a stand-in body, such as a reply preview', () => {
    const preview = {
      text: 'Nice',
      location: { identifier: PARENT_ID, name: '', service: 'DOCUMENT' },
    };
    expect(postStoredOnChain({ data: preview })).toBe(false);
  });
});

describe('the larger size', () => {
  it('is a quarter over the body text', () => {
    expect(onChainFontSize('1rem')).toBe('calc(1rem * 1.25)');
    expect(onChainFontSize('1.0625rem')).toBe('calc(1.0625rem * 1.25)');
    expect(onChainFontSize(16)).toBe('20px');
    expect(onChainFontSize(undefined)).toBe('calc(1rem * 1.25)');
  });
});
