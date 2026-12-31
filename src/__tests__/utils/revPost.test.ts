import { beforeEach, describe, expect, it, vi } from 'vitest';
import {
  postAuxiliaryResources,
  publishPost,
  updatePost,
  type Post,
} from '../../utils/postQdn';
import {
  REV_POST_MAX,
  buildRevVideoMetadata,
  isRevPostPhoto,
  loneRevOf,
  readRevPostItems,
  revPostDateLine,
  revIsCovered,
  revPostItemFromRow,
  revPostLinks,
  type RevPostItem,
} from '../../utils/revPost';
import { parseQdnImageEmbed } from '../../utils/qdnImageEmbeds';
import { packHashtagKeywords } from '../../utils/hashtagSearch';
import { parseRevShareLink } from '../../utils/revShareLinks';

vi.mock('qapp-core', () => ({
  objectToBase64: async (value: unknown) => btoa(JSON.stringify(value)),
  EnumCollisionStrength: { HIGH: 14 },
  QortalMetadata: {},
}));

// The poster's small copy needs a real image decoder.
vi.mock('../../utils/revPostCard', () => ({
  makePostThumbnail: async () => 'data:image/webp;base64,UE9TVEVS',
}));

// Each Rev's document, by identifier: what lies over its photo or video.
const revLayers = new Map<
  string,
  { type: string; behind?: boolean; text?: string }[]
>();
vi.mock('../../utils/revQdn', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../../utils/revQdn')>()),
  fetchRevDocument: async (_name: string, identifier: string) => {
    const layers = revLayers.get(identifier);
    return layers ? { layers } : null;
  },
}));

const DAY = 24 * 60 * 60 * 1000;
const SHARED = new Date(2026, 11, 6, 15, 0).getTime();

const photo: RevPostItem = {
  name: 'alice',
  identifier: 'revA',
  createdAt: SHARED - 60_000,
  type: 'image',
  mimeType: 'image/webp',
  batchId: 'b1',
  batchIndex: 0,
};
const video: RevPostItem = {
  name: 'alice',
  identifier: 'revB',
  createdAt: SHARED - 30_000,
  type: 'video',
  durationMs: 12_400,
  mimeType: 'video/mp4',
  batchId: 'b1',
  batchIndex: 1,
};

function decode(base64: string) {
  return JSON.parse(atob(base64));
}

describe('revPost', () => {
  it('keeps only the author’s own Revs, each once, at most a set', () => {
    const many = Array.from({ length: REV_POST_MAX + 3 }, (_, index) => ({
      ...photo,
      identifier: `rev${index}`,
    }));
    expect(readRevPostItems({ name: 'alice', revs: many })).toHaveLength(
      REV_POST_MAX
    );
    expect(
      readRevPostItems({
        name: 'alice',
        revs: [
          photo,
          photo,
          { ...video, name: 'mallory' },
          { ...video, type: 'gif' },
          { ...video, createdAt: Number.NaN },
          { ...video, identifier: 'bad id with spaces' },
          'nonsense',
        ],
      })
    ).toEqual([photo]);
    expect(readRevPostItems({ name: 'alice' })).toEqual([]);
    expect(readRevPostItems(null)).toEqual([]);
  });

  it('drops what a post can’t vouch for', () => {
    const [item] = readRevPostItems({
      name: 'alice',
      revs: [
        {
          ...video,
          mimeType: 'text/html',
          batchId: 'Not A Batch!',
          batchIndex: 99,
          durationMs: -5,
        },
      ],
    });
    expect(item).toEqual({
      name: 'alice',
      identifier: 'revB',
      createdAt: video.createdAt,
      type: 'video',
    });
  });

  it('says when it was shared, and when an older Rev was made', () => {
    expect(revPostDateLine(1, SHARED, [SHARED - 60_000], 'en-GB')).toBe(
      'Rev shared on 6 December 2026'
    );
    expect(revPostDateLine(1, SHARED, [SHARED - 3 * DAY], 'en-GB')).toBe(
      'Rev shared on 6 December 2026 · made 3 December'
    );
    expect(
      revPostDateLine(3, SHARED, [SHARED, SHARED - 400 * DAY], 'en-GB')
    ).toBe('3 Revs shared on 6 December 2026 · made 1 November 2025');
    expect(revPostDateLine(2, SHARED, [], 'en-GB')).toBe(
      '2 Revs shared on 6 December 2026'
    );
  });

  it('links each photo where its Rev keeps it, then the first Rev', () => {
    const links = revPostLinks([video, photo]);
    expect(links).toHaveLength(2);
    const embed = parseQdnImageEmbed(links[0]);
    expect(embed).toMatchObject({
      name: 'alice',
      identifier: 'revA_m',
      mimeType: 'image/webp',
    });
    expect(isRevPostPhoto([photo], embed!)).toBe(true);
    expect(isRevPostPhoto([video], embed!)).toBe(false);
    expect(parseRevShareLink(links[1])).toMatchObject({
      name: 'alice',
      identifier: 'revB',
    });
    expect(revPostLinks([])).toEqual([]);
  });

  it('points a video stub at the Rev’s own video, never at Q-Tube', () => {
    const metadata = buildRevVideoMetadata(video, 'data:image/webp;base64,AA');
    expect(metadata.videoReference).toEqual({
      name: 'alice',
      identifier: 'revB_m',
      service: 'VIDEO',
    });
    expect(metadata.duration).toBe(12);
    expect(metadata.videoType).toBe('video/mp4');
    expect(metadata.videoImage).toBe('data:image/webp;base64,AA');
    expect(metadata.rev).toEqual({ name: 'alice', identifier: 'revB' });
  });

  it('makes an item from a listing only when it knows the kind', () => {
    const row = { name: 'alice', identifier: 'revC', created: SHARED };
    expect(revPostItemFromRow(row, null)).toBeNull();
    expect(
      revPostItemFromRow({ ...row, type: 'video', durationMs: 5000 }, null)
    ).toEqual({
      name: 'alice',
      identifier: 'revC',
      createdAt: SHARED,
      type: 'video',
      durationMs: 5000,
    });
  });
});

describe('a post that is one Rev', () => {
  const links = (items: RevPostItem[]) => revPostLinks(items).join('\n\n');
  const lone = (extra: Record<string, unknown> = {}) => ({
    name: 'alice',
    revs: [photo],
    text: links([photo]),
    ...extra,
  });

  it('is the Rev when the post holds only it and the links it carries', () => {
    expect(loneRevOf(lone())?.identifier).toBe('revA');
    // With the link back into Torq, or the photo link's parts reordered.
    expect(
      loneRevOf(
        lone({
          text: `${links([photo])}\nqortal://APP/Torq/post/alice/p1`,
        })
      )?.identifier
    ).toBe('revA');
    expect(
      loneRevOf(
        lone({
          text: 'qortal://use-embed/IMAGE?identifier=revA_m&name=alice\nqortal://APP/Torq/rev/alice/revA',
        })
      )?.identifier
    ).toBe('revA');
    // A video Rev, pointed at through its stub.
    expect(
      loneRevOf({
        name: 'alice',
        revs: [video],
        text: links([video]),
        videos: [{ identifier: 'torq_revpost_x', name: 'alice' }],
      })?.identifier
    ).toBe('revB');
  });

  it('stays a post of its own with anything more', () => {
    expect(
      loneRevOf(lone({ text: `${links([photo])}\nLook at this` }))
    ).toBeNull();
    expect(
      loneRevOf(lone({ revs: [photo, video], text: links([photo, video]) }))
    ).toBeNull();
    expect(loneRevOf(lone({ poll: { options: [] } }))).toBeNull();
    expect(loneRevOf(lone({ images: [{ src: 'x' }] }))).toBeNull();
    expect(loneRevOf(lone({ attachments: [{}] }))).toBeNull();
    expect(
      loneRevOf(lone({ videos: [{ identifier: 'clip', name: 'alice' }] }))
    ).toBeNull();
    expect(
      loneRevOf(
        lone({ text: `${links([photo])}\nqortal://APP/Torq/rev/bob/revZ` })
      )
    ).toBeNull();
    expect(loneRevOf(lone({ groupId: 7 }))).toBeNull();
    // Someone else's Rev isn't a Rev post at all.
    expect(loneRevOf(lone({ name: 'bob' }))).toBeNull();
  });
});

describe('a covered Rev', () => {
  it('is one with text, stickers or a drawing over its photo or video', () => {
    expect(revIsCovered({ layers: [] })).toBe(false);
    expect(revIsCovered({ layers: [{ type: 'image', behind: true }] })).toBe(
      false
    );
    expect(revIsCovered({ layers: [{ type: 'sticker' }] })).toBe(true);
    expect(revIsCovered({ layers: [{ type: 'text' }] })).toBe(true);
    expect(revIsCovered({ layers: [{ type: 'image' }] })).toBe(true);
    expect(revIsCovered({ layers: [], drawing: { identifier: 'd' } })).toBe(
      true
    );
    // Unread, it can't be shown bare.
    expect(revIsCovered(null)).toBe(true);
  });

  it('leaves its photo out of the links other apps see', () => {
    const links = revPostLinks([photo, video], new Set(['revA']));
    expect(links.join(' ')).not.toContain('revA_m');
    expect(links).toContain('qortal://APP/Torq/rev/alice/revA');
  });
});

describe('publishing a Rev post', () => {
  beforeEach(() => {
    revLayers.clear();
    revLayers.set('revA', []);
    revLayers.set('revB', []);
  });

  async function publish(
    extra: Partial<Parameters<typeof publishPost>[0]> = {}
  ) {
    const publishMultipleResources = vi.fn(async () => undefined);
    const updateNewResources = vi.fn();
    const addNewResources = vi.fn();
    await publishPost({
      text: 'Out on the hills',
      media: [],
      identifierOperations: {
        buildIdentifier: async () => 'POST_1',
        hashString: async () => 'hash',
      },
      addNewResources,
      userName: 'alice',
      publishMultipleResources,
      updateNewResources,
      revs: [photo, video],
      ...extra,
    });
    const resources = (
      publishMultipleResources.mock.calls[0] as unknown as [
        Array<Record<string, unknown>>,
      ]
    )[0];
    return { resources, updateNewResources, addNewResources };
  }

  it('uploads nothing again: one small stub per video, and the post', async () => {
    const { resources, updateNewResources } = await publish();
    expect(resources.map((resource) => resource.service)).toEqual([
      'DOCUMENT',
      'DOCUMENT',
    ]);
    const stub = resources[0];
    expect(stub.identifier).toMatch(/^torq_revpost_/);
    expect(stub.identifier).not.toMatch(/^qtube_vid_|_metadata$/);
    expect(stub).not.toHaveProperty('tag1');
    expect(decode(stub.base64 as string).videoReference).toEqual({
      name: 'alice',
      identifier: 'revB_m',
      service: 'VIDEO',
    });
    expect(decode(stub.base64 as string).videoImage).toBe(
      'data:image/webp;base64,UE9TVEVS'
    );
    // The new stub is known at once, so the post's video loads without a wait.
    expect(updateNewResources).toHaveBeenCalledWith([
      expect.objectContaining({
        qortalMetadata: expect.objectContaining({
          identifier: stub.identifier,
        }),
      }),
    ]);

    const post = decode(resources[1].base64 as string) as Post;
    expect(post.revs).toEqual([photo, video]);
    expect(post.videos).toEqual([
      {
        identifier: stub.identifier,
        service: 'DOCUMENT',
        name: 'alice',
        mimeType: 'video/mp4',
        source: 'rev',
      },
    ]);
    expect(post.images).toBeUndefined();
    // Other apps see the photo and a way into the Revs.
    expect(post.text).toContain('Out on the hills');
    expect(post.text).toContain(
      'qortal://use-embed/IMAGE?name=alice&identifier=revA_m'
    );
    expect(post.text).toContain('qortal://APP/Torq/rev/alice/revA');
  });

  it('gives covered Revs no photo link or video stub: other apps would show them bare', async () => {
    revLayers.set('revA', [{ type: 'sticker' }]);
    revLayers.set('revB', [{ type: 'text' }]);
    const { resources } = await publish();
    expect(resources).toHaveLength(1);
    const post = decode(resources[0].base64 as string) as Post;
    expect(post.revs).toEqual([photo, video]);
    expect(post.videos ?? []).toEqual([]);
    expect(post.text).not.toContain('revA_m');
    expect(post.text).toContain('qortal://APP/Torq/rev/alice/revA');
  });

  it('carries the #tags written on its Revs, so the post is found under them', async () => {
    revLayers.set('revA', [
      { type: 'text', text: '@{Biohackers Corner}\n#BESTSELLER' },
    ]);
    revLayers.set('revB', [{ type: 'text', text: 'Late #hills light' }]);
    const { resources } = await publish({ text: 'Out on the #hills' });
    const description = String(resources[0].description);
    expect(description).toContain(
      packHashtagKeywords(['#hills', '#BESTSELLER'])
    );

    // An edit keeps them.
    const published = decode(resources[0].base64 as string) as Post;
    const publishMultipleResources = vi.fn(async () => undefined);
    await updatePost(
      'alice',
      'POST_1',
      'Out again',
      {},
      vi.fn(),
      {
        qortalMetadata: {
          name: 'alice',
          service: 'DOCUMENT',
          identifier: 'POST_1',
          created: SHARED,
        },
        data: published,
      } as never,
      publishMultipleResources,
      []
    );
    const edited = (
      publishMultipleResources.mock.calls[0] as unknown as [
        Array<Record<string, unknown>>,
      ]
    )[0].find((resource) => resource.identifier === 'POST_1');
    expect(String(edited?.description)).toContain(
      packHashtagKeywords(['#BESTSELLER', '#hills'])
    );
  });

  it('keeps someone else’s Revs out of your post', async () => {
    const { resources } = await publish({
      revs: [{ ...video, name: 'bob' }],
    });
    expect(resources).toHaveLength(1);
    const post = decode(resources[0].base64 as string) as Post;
    expect(post.revs).toBeUndefined();
    expect(post.videos).toBeUndefined();
  });

  it('won’t put Revs in a group post', async () => {
    await expect(publish({ groupId: 7 })).rejects.toThrow(/public feed/);
  });

  it('keeps the Revs, their videos and links through an edit', async () => {
    const { resources } = await publish();
    const published = decode(resources[1].base64 as string) as Post;
    const publishMultipleResources = vi.fn(async () => undefined);
    const { published: edited } = await updatePost(
      'alice',
      'POST_1',
      'Out on the hills, again',
      {},
      vi.fn(),
      {
        qortalMetadata: {
          name: 'alice',
          service: 'DOCUMENT',
          identifier: 'POST_1',
          created: SHARED,
        },
        data: published,
      } as never,
      publishMultipleResources,
      // The composer sends no Rev media: the post keeps its own.
      []
    );
    expect(edited.revs).toEqual([photo, video]);
    expect(edited.videos).toEqual(published.videos);
    expect(edited.text).toContain('Out on the hills, again');
    expect(edited.text).toContain('identifier=revA_m');
    expect(edited.text).toContain('qortal://APP/Torq/rev/alice/revA');
  });
});

describe('deleting a Rev post', () => {
  it('takes its video stub, never the Rev’s video', async () => {
    const lookup = vi.fn(async () => ({ created: SHARED }));
    const extras = await postAuxiliaryResources(
      {
        text: '',
        timestamp: SHARED,
        name: 'alice',
        videos: [
          {
            identifier: 'torq_revpost_AbC12345',
            service: 'DOCUMENT',
            name: 'alice',
            source: 'rev',
          },
        ],
      } as Post,
      'alice',
      [SHARED],
      lookup
    );
    expect(extras).toEqual([
      expect.objectContaining({
        service: 'DOCUMENT',
        identifier: 'torq_revpost_AbC12345',
      }),
    ]);
    expect(lookup).not.toHaveBeenCalled();
  });
});
