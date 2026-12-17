import { beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('qapp-core', () => ({
  EnumCollisionStrength: { HIGH: 'HIGH', LOW: 'LOW' },
  objectToBase64: vi.fn(
    async (value: unknown) => `b64:${JSON.stringify(value)}`
  ),
}));

const qortalRequestMock = vi.fn();
(globalThis as { qortalRequest?: unknown }).qortalRequest = qortalRequestMock;

import { ENTITY_REV, ENTITY_ROOT } from '../../constants/qdn';
import { REV_MAX_VIDEO_MS, REV_VIDEO_GRACE_MS } from '../../constants/revs';
import { resetQdnResourceCaches } from '../../utils/qdnResourceSearch';
import {
  REV_BATCH_ID_PATTERN,
  REV_TITLE,
  RevBatchItemError,
  buildRevDescription,
  buildRevIdentifier,
  fetchRevDocument,
  newRevBatchId,
  parseRevDescription,
  parseRevLinkPath,
  publishRevBatch,
  publishRevEdit,
  revFilename,
  revMediaIdentifier,
  revPosterIdentifier,
  revResources,
  revRowFromResource,
  searchRevRows,
  searchRevRowsByHashtag,
  type PublishRevBatchParams,
  type RevBatchItem,
} from '../../utils/revQdn';
import type { RevDocument, RevImageLayer } from '../../utils/revLayers';

/** A video a minute past the longest a Rev may be. */
const TOO_LONG_MS = REV_MAX_VIDEO_MS + 60_000;

const PREFIX = 'app-rev-root-';
const REV_ID = `${PREFIX}uid123-v1`;

function makeOps() {
  return {
    buildIdentifier: vi.fn(async () => REV_ID),
    buildSearchPrefix: vi.fn(async () => PREFIX),
    hashString: vi.fn(async (value: string) => `h_${value}`),
  };
}

function textLayer(text: string) {
  return {
    id: 'caption',
    type: 'text' as const,
    z: 1,
    x: 540,
    y: 700,
    scale: 1,
    rotation: 0,
    text,
    style: 'classic' as const,
    color: '#ffffff',
    background: 'none' as const,
    align: 'center' as const,
    size: 72,
  };
}

const frame = {
  background: 'blur',
  media: { x: 540, y: 960, scale: 1, rotation: 0 },
};

describe('revQdn identifiers', () => {
  it('builds a Rev identifier under the Rev entity at the root', async () => {
    const ops = makeOps();
    await expect(buildRevIdentifier(ops)).resolves.toBe(REV_ID);
    expect(ops.buildIdentifier).toHaveBeenCalledWith(ENTITY_REV, ENTITY_ROOT);
  });

  it('refuses to go on without an identifier', async () => {
    await expect(
      buildRevIdentifier({ buildIdentifier: vi.fn(async () => null) })
    ).rejects.toThrow('Failed to create a Rev identifier');
  });

  it('names the media and poster after the Rev', () => {
    expect(revMediaIdentifier(REV_ID)).toBe(`${REV_ID}_m`);
    expect(revPosterIdentifier(REV_ID)).toBe(`${REV_ID}_p`);
    expect(revPosterIdentifier(REV_ID).length).toBeLessThanOrEqual(64);
  });

  it('picks a file name from the mime type', () => {
    expect(revFilename('rev', 'image/webp')).toBe('rev.webp');
    expect(revFilename('rev', 'image/jpeg')).toBe('rev.jpg');
    expect(revFilename('rev', 'video/webm')).toBe('rev.webm');
    expect(revFilename('rev', 'video/quicktime')).toBe('rev.mp4');
  });
});

describe('revQdn descriptions', () => {
  it('writes the media type and length, then mention markers', () => {
    expect(
      buildRevDescription({ type: 'video', durationMs: 42_000.4 }, [
        '~@h_bob~',
        '~@h_carol~',
      ])
    ).toBe('rv1;v;42000,~@h_bob~,~@h_carol~');
  });

  it('adds #tags after the mentions, in the form posts use', () => {
    expect(
      buildRevDescription(
        { type: 'image', durationMs: 6000 },
        ['~@h_bob~'],
        null,
        ['#Sunset', '#beach', '#sunset']
      )
    ).toBe('rv1;i;6000,~@h_bob~,~#sunset~,~#beach~');
  });

  it('keeps mentions over #tags when both do not fit', () => {
    const markers = Array.from(
      { length: 30 },
      (_, index) => `~@${'x'.repeat(14)}${index}~`
    );
    const description = buildRevDescription(
      { type: 'image', durationMs: 6000 },
      markers,
      null,
      ['#tag']
    );
    expect(new TextEncoder().encode(description).length).toBeLessThanOrEqual(
      240
    );
    expect(description).not.toContain('~#tag~');
    expect(parseRevDescription(`rv1;v;42000,~@h_bob~,~#tag~`)).toEqual({
      type: 'video',
      durationMs: 42000,
    });
  });

  it('stops adding mentions before Qortal’s 240 byte limit', () => {
    const markers = Array.from(
      { length: 30 },
      (_, index) => `~@${'x'.repeat(14)}${index}~`
    );
    const description = buildRevDescription(
      { type: 'image', durationMs: 6000 },
      markers
    );
    expect(new TextEncoder().encode(description).length).toBeLessThanOrEqual(
      240
    );
    expect(description.startsWith('rv1;i;6000,')).toBe(true);
  });

  it('reads back what it wrote', () => {
    expect(parseRevDescription('rv1;v;42000,~@h_bob~')).toEqual({
      type: 'video',
      durationMs: 42_000,
    });
    expect(parseRevDescription('rv1;i;6000')).toEqual({
      type: 'image',
      durationMs: 6000,
    });
  });

  it('ignores descriptions that are not from a Rev', () => {
    expect(parseRevDescription('~#tag~')).toEqual({});
    expect(parseRevDescription(undefined)).toEqual({});
    expect(parseRevDescription('rv1;x;nope')).toEqual({});
  });

  it('writes a Rev’s place in a set after its length', () => {
    const place = { batchId: 'mgd3k2x1', batchIndex: 2 };
    expect(
      buildRevDescription({ type: 'image', durationMs: 6000 }, [], place)
    ).toBe('rv1;i;6000;mgd3k2x1.2');
    expect(
      buildRevDescription(
        { type: 'video', durationMs: 42_000 },
        ['~@h_bob~'],
        place
      )
    ).toBe('rv1;v;42000;mgd3k2x1.2,~@h_bob~');
  });

  it('writes exactly what it always did without a place', () => {
    const info = { type: 'video' as const, durationMs: 42_000 };
    expect(buildRevDescription(info, ['~@h_bob~'], null)).toBe(
      'rv1;v;42000,~@h_bob~'
    );
    expect(buildRevDescription(info, ['~@h_bob~'], undefined)).toBe(
      buildRevDescription(info, ['~@h_bob~'])
    );
  });

  it('leaves out a place readers would refuse', () => {
    const info = { type: 'image' as const, durationMs: 6000 };
    expect(
      buildRevDescription(info, [], { batchId: 'NOPE', batchIndex: 1 })
    ).toBe('rv1;i;6000');
    expect(
      buildRevDescription(info, [], { batchId: 'set1', batchIndex: 1.5 })
    ).toBe('rv1;i;6000');
    expect(
      buildRevDescription(info, [], { batchId: 'set1', batchIndex: -1 })
    ).toBe('rv1;i;6000');
  });

  it('still fits 12 mentions with a place, inside 240 bytes', () => {
    // qapp-core's HIGH hashes are 14 characters.
    const markers = Array.from(
      { length: 20 },
      (_, index) => `~@${String(index).padStart(14, 'x')}~`
    );
    const longest = {
      type: 'video' as const,
      durationMs: REV_MAX_VIDEO_MS + REV_VIDEO_GRACE_MS,
    };
    const withPlace = buildRevDescription(longest, markers, {
      batchId: 'mgd3k2x1',
      batchIndex: 9,
    });
    const without = buildRevDescription(longest, markers);
    expect(new TextEncoder().encode(withPlace).length).toBeLessThanOrEqual(240);
    expect(withPlace.split(',')).toHaveLength(13);
    expect(without.split(',')).toHaveLength(13);
    expect(withPlace.startsWith('rv1;v;180500;mgd3k2x1.9,')).toBe(true);
  });

  it('reads a Rev’s place in a set back', () => {
    expect(parseRevDescription('rv1;i;6000;mgd3k2x1.2,~@h_bob~')).toEqual({
      type: 'image',
      durationMs: 6000,
      batchId: 'mgd3k2x1',
      batchIndex: 2,
    });
  });

  it('ignores a malformed place and keeps the rest', () => {
    for (const place of ['x.y', 'ABC.1', 'a.100', 'a', '.1', 'a.', 'a.1.2']) {
      expect(parseRevDescription(`rv1;v;30000;${place}`)).toEqual({
        type: 'video',
        durationMs: 30_000,
      });
    }
  });

  it('makes set ids readers accept', () => {
    expect(newRevBatchId(1_790_000_000_000)).toBe(
      (1_790_000_000_000).toString(36)
    );
    expect(newRevBatchId(1_790_000_000_000)).toHaveLength(8);
    expect(REV_BATCH_ID_PATTERN.test(newRevBatchId())).toBe(true);
  });
});

describe('revQdn search', () => {
  beforeEach(() => {
    resetQdnResourceCaches();
  });

  it('reads a search row with its listing details', () => {
    expect(
      revRowFromResource(
        {
          name: 'alice',
          identifier: REV_ID,
          created: 1000,
          metadata: { description: 'rv1;v;30000' },
        },
        PREFIX
      )
    ).toEqual({
      name: 'alice',
      identifier: REV_ID,
      created: 1000,
      type: 'video',
      durationMs: 30_000,
    });
  });

  it('reads a search row’s place in a set', () => {
    expect(
      revRowFromResource(
        {
          name: 'alice',
          identifier: REV_ID,
          created: 1000,
          metadata: { description: 'rv1;i;6000;mgd3k2x1.3' },
        },
        PREFIX
      )
    ).toEqual({
      name: 'alice',
      identifier: REV_ID,
      created: 1000,
      type: 'image',
      durationMs: 6000,
      batchId: 'mgd3k2x1',
      batchIndex: 3,
    });
  });

  it('skips rows that are not Revs', () => {
    expect(
      revRowFromResource({ name: 'a', identifier: 'other', created: 1 }, PREFIX)
    ).toBeNull();
    expect(
      revRowFromResource({ identifier: REV_ID, created: 1 }, PREFIX)
    ).toBeNull();
    expect(
      revRowFromResource({ name: 'a', identifier: REV_ID }, PREFIX)
    ).toBeNull();
    expect(revRowFromResource(null, PREFIX)).toBeNull();
  });

  it('asks Core for one person’s Rev documents, newest first', async () => {
    const fetchResourcesResultsOnly = vi.fn(async () => [
      { name: 'alice', identifier: `${PREFIX}a`, created: 1 },
      { name: 'alicea', identifier: `${PREFIX}b`, created: 3 },
      { name: 'alice', identifier: `${PREFIX}c`, created: 2 },
    ]);

    const rows = await searchRevRows({ fetchResourcesResultsOnly }, makeOps(), {
      name: 'alice',
      after: 500.7,
      limit: 50,
    });

    expect(fetchResourcesResultsOnly).toHaveBeenCalledWith({
      service: 'DOCUMENT',
      identifier: PREFIX,
      prefix: true,
      reverse: true,
      mode: 'ALL',
      includeMetadata: true,
      limit: 50,
      name: 'alice',
      exactMatchNames: true,
      after: 500,
    });
    expect(rows.map((row) => row.identifier)).toEqual([
      `${PREFIX}c`,
      `${PREFIX}a`,
    ]);
  });

  it('lists a set newest first, the reverse of the order it plays in', async () => {
    const fetchResourcesResultsOnly = vi.fn(async () => [
      {
        name: 'alice',
        identifier: `${PREFIX}s0`,
        created: 1005,
        metadata: { description: 'rv1;i;6000;set1.0' },
      },
      { name: 'alice', identifier: `${PREFIX}old`, created: 900 },
      {
        name: 'alice',
        identifier: `${PREFIX}s2`,
        created: 1001,
        metadata: { description: 'rv1;i;6000;set1.2' },
      },
      {
        name: 'alice',
        identifier: `${PREFIX}s1`,
        created: 1003,
        metadata: { description: 'rv1;i;6000;set1.1' },
      },
    ]);
    const rows = await searchRevRows({ fetchResourcesResultsOnly }, makeOps(), {
      name: 'alice',
    });
    expect(rows.map((row) => row.identifier)).toEqual([
      `${PREFIX}s2`,
      `${PREFIX}s1`,
      `${PREFIX}s0`,
      `${PREFIX}old`,
    ]);
  });

  it('finds Revs by #tag anywhere in the description', async () => {
    const fetchResourcesResultsOnly = vi.fn(async () => [
      {
        name: 'bob',
        identifier: `${PREFIX}b`,
        created: 2000,
        metadata: { description: 'rv1;i;6000,~#sunset~' },
      },
      { name: 'eve', identifier: 'post-elsewhere', created: 3000 },
      {
        name: 'alice',
        identifier: `${PREFIX}a`,
        created: 1000,
        metadata: { description: 'rv1;v;9000,~@h_bob~,~#sunset~' },
      },
    ]);
    const rows = await searchRevRowsByHashtag(
      { fetchResourcesResultsOnly },
      makeOps(),
      '#Sunset'
    );

    const [params] = fetchResourcesResultsOnly.mock.calls[0] as unknown as [
      Record<string, unknown>,
    ];
    expect(params).toMatchObject({
      service: 'DOCUMENT',
      identifier: PREFIX,
      description: encodeURIComponent('~#sunset~'),
    });
    // A prefix search would anchor the description to the tag too.
    expect(params.prefix).toBeUndefined();
    expect(rows.map((row) => row.identifier)).toEqual([
      `${PREFIX}b`,
      `${PREFIX}a`,
    ]);
  });

  it('searches nothing for an empty #tag', async () => {
    const fetchResourcesResultsOnly = vi.fn(async () => []);
    expect(
      await searchRevRowsByHashtag(
        { fetchResourcesResultsOnly },
        makeOps(),
        '#'
      )
    ).toEqual([]);
    expect(fetchResourcesResultsOnly).not.toHaveBeenCalled();
  });

  it('searches several names at once', async () => {
    const fetchResourcesResultsOnly = vi.fn(async () => []);
    await searchRevRows({ fetchResourcesResultsOnly }, makeOps(), {
      names: ['bob', 'carol'],
    });
    expect(fetchResourcesResultsOnly).toHaveBeenCalledWith(
      expect.objectContaining({
        names: ['bob', 'carol'],
        exactMatchNames: true,
        limit: 100,
      })
    );
  });
});

describe('fetchRevDocument', () => {
  beforeEach(() => {
    qortalRequestMock.mockReset();
  });

  const document = {
    version: 1,
    name: 'alice',
    createdAt: 1,
    media: {
      type: 'image',
      service: 'IMAGE',
      identifier: `${REV_ID}_m`,
      mimeType: 'image/webp',
      width: 1080,
      height: 1920,
    },
    poster: {
      service: 'IMAGE',
      identifier: `${REV_ID}_p`,
      width: 360,
      height: 640,
    },
    frame,
    durationMs: 6000,
    layers: [textLayer('héllo')],
    mentions: [],
  };

  it('reads a document the host already parsed', async () => {
    qortalRequestMock.mockResolvedValueOnce(document);
    await expect(fetchRevDocument('alice', REV_ID)).resolves.toEqual(document);
    expect(qortalRequestMock).toHaveBeenCalledWith({
      action: 'FETCH_QDN_RESOURCE',
      name: 'alice',
      service: 'DOCUMENT',
      identifier: REV_ID,
    });
  });

  it('reads a base64 document, keeping non-English text', async () => {
    const bytes = new TextEncoder().encode(JSON.stringify(document));
    const base64 = btoa(String.fromCharCode(...bytes));
    qortalRequestMock.mockResolvedValueOnce(base64);
    const rev = await fetchRevDocument('alice', REV_ID);
    expect(rev?.layers[0]).toMatchObject({ text: 'héllo' });
  });

  it('returns null for someone else’s document, junk, or a failed fetch', async () => {
    qortalRequestMock.mockResolvedValueOnce({ ...document, name: 'mallory' });
    await expect(fetchRevDocument('alice', REV_ID)).resolves.toBeNull();
    qortalRequestMock.mockResolvedValueOnce('not json');
    await expect(fetchRevDocument('alice', REV_ID)).resolves.toBeNull();
    qortalRequestMock.mockRejectedValueOnce(new Error('offline'));
    await expect(fetchRevDocument('alice', REV_ID)).resolves.toBeNull();
  });
});

describe('publishRevBatch with one Rev', () => {
  beforeEach(() => {
    resetQdnResourceCaches();
  });

  /** A Rev shared on its own: a set of one. */
  async function publishOne({
    userName,
    identifierOperations,
    publishMultipleResources,
    now,
    ...item
  }: Omit<PublishRevBatchParams, 'items' | 'batchId' | 'onReserved'> &
    RevBatchItem) {
    const [rev] = await publishRevBatch({
      userName,
      identifierOperations,
      publishMultipleResources,
      now,
      items: [item],
    });
    return rev;
  }

  it('publishes the photo, the poster, and the document in one go', async () => {
    const publishMultipleResources = vi.fn(async () => []);
    const photo = new Blob(['photo'], { type: 'image/webp' });
    const poster = new Blob(['poster'], { type: 'image/jpeg' });

    const result = await publishOne({
      userName: 'alice',
      identifierOperations: makeOps(),
      publishMultipleResources,
      media: {
        file: photo,
        type: 'image',
        mimeType: 'image/webp',
        width: 1080,
        height: 1920,
      },
      poster: { file: poster, width: 360, height: 640 },
      frame,
      layers: [textLayer('Hi @bob and @{Q Name}')],
      now: 1_700_000_000_000,
    });

    expect(result.identifier).toBe(REV_ID);
    expect(result.document).toMatchObject({
      version: 1,
      name: 'alice',
      createdAt: 1_700_000_000_000,
      durationMs: 6000,
      mentions: ['bob', 'Q Name'],
      media: { type: 'image', service: 'IMAGE', identifier: `${REV_ID}_m` },
      poster: {
        service: 'IMAGE',
        identifier: `${REV_ID}_p`,
        width: 360,
        height: 640,
      },
    });

    expect(publishMultipleResources).toHaveBeenCalledTimes(1);
    const [resources] = publishMultipleResources.mock.calls[0] as unknown as [
      Array<Record<string, unknown>>,
    ];
    expect(
      resources.map((resource) => [resource.service, resource.identifier])
    ).toEqual([
      ['IMAGE', `${REV_ID}_m`],
      ['IMAGE', `${REV_ID}_p`],
      ['DOCUMENT', REV_ID],
    ]);
    expect(resources.every((resource) => resource.name === 'alice')).toBe(true);
    expect(resources.every((resource) => resource.title === REV_TITLE)).toBe(
      true
    );
    expect((resources[0].file as File).name).toBe('rev.webp');
    expect((resources[1].file as File).name).toBe('rev-poster.jpg');
    expect(resources[2]).toMatchObject({
      filename: 'rev.json',
      description: 'rv1;i;6000,~@h_bob~,~@h_Q Name~',
      base64: `b64:${JSON.stringify(result.document)}`,
    });
  });

  it('keeps the like emoji chosen for the Rev', async () => {
    const publish = (likeEmoji: string | null) =>
      publishOne({
        userName: 'alice',
        identifierOperations: makeOps(),
        publishMultipleResources: vi.fn(async () => []),
        media: {
          file: new Blob(['photo'], { type: 'image/webp' }),
          type: 'image',
          mimeType: 'image/webp',
          width: 1080,
          height: 1920,
        },
        poster: {
          file: new Blob(['poster'], { type: 'image/jpeg' }),
          width: 360,
          height: 640,
        },
        frame,
        layers: [],
        likeEmoji,
      });
    expect((await publish('😂')).document.likeEmoji).toBe('😂');
    expect((await publish(null)).document).not.toHaveProperty('likeEmoji');
  });

  it('publishes a video under the VIDEO service with its length', async () => {
    const publishMultipleResources = vi.fn(async () => []);
    const video = new File(['video'], 'clip.mov', { type: 'video/mp4' });

    const { document } = await publishOne({
      userName: 'alice',
      identifierOperations: makeOps(),
      publishMultipleResources,
      media: {
        file: video,
        type: 'video',
        mimeType: 'video/mp4',
        width: 720,
        height: 1280,
        durationMs: 30_000,
      },
      poster: {
        file: new Blob(['p'], { type: 'image/webp' }),
        width: 360,
        height: 640,
      },
      frame,
      layers: [],
    });

    expect(document.durationMs).toBe(30_000);
    const [resources] = publishMultipleResources.mock.calls[0] as unknown as [
      Array<Record<string, unknown>>,
    ];
    expect(resources[0]).toMatchObject({
      service: 'VIDEO',
      filename: 'rev.mp4',
    });
    expect(resources[2].description).toBe('rv1;v;30000');
  });

  it('publishes a drawing and counts mention stickers', async () => {
    const publishMultipleResources = vi.fn(async () => []);
    const { document } = await publishOne({
      userName: 'alice',
      identifierOperations: makeOps(),
      publishMultipleResources,
      media: {
        file: new Blob(['p'], { type: 'image/webp' }),
        type: 'image',
        mimeType: 'image/webp',
        width: 1080,
        height: 1920,
      },
      poster: {
        file: new Blob(['p'], { type: 'image/jpeg' }),
        width: 360,
        height: 640,
      },
      drawing: {
        file: new Blob(['d'], { type: 'image/png' }),
        width: 1080,
        height: 1920,
      },
      frame,
      layers: [
        {
          id: 'm',
          type: 'mention',
          z: 1,
          x: 540,
          y: 960,
          scale: 1,
          rotation: 0,
          name: 'bob',
          variant: 0,
        },
      ],
    });

    expect(document.drawing).toEqual({
      service: 'IMAGE',
      identifier: `${REV_ID}_d`,
      width: 1080,
      height: 1920,
    });
    expect(document.mentions).toEqual(['bob']);
    const [resources] = publishMultipleResources.mock.calls[0] as unknown as [
      Array<Record<string, unknown>>,
    ];
    expect(resources.map((resource) => resource.identifier)).toEqual([
      `${REV_ID}_m`,
      `${REV_ID}_p`,
      `${REV_ID}_d`,
      REV_ID,
    ]);
    expect((resources[2].file as File).name).toBe('rev-drawing.png');
    expect(resources[3].description).toBe('rv1;i;6000,~@h_bob~');
  });

  it('needs a Qortal name', async () => {
    await expect(
      publishOne({
        userName: '',
        identifierOperations: makeOps(),
        publishMultipleResources: vi.fn(),
        media: {
          file: new Blob(),
          type: 'image',
          mimeType: 'image/webp',
          width: 1,
          height: 1,
        },
        poster: { file: new Blob(), width: 360, height: 640 },
        frame,
        layers: [],
      })
    ).rejects.toThrow('A Qortal name is required to post a Rev');
  });

  it('refuses a video too long for a Rev before publishing anything', async () => {
    const publishMultipleResources = vi.fn();
    await expect(
      publishOne({
        userName: 'alice',
        identifierOperations: makeOps(),
        publishMultipleResources,
        media: {
          file: new Blob(['v'], { type: 'video/mp4' }),
          type: 'video',
          mimeType: 'video/mp4',
          width: 720,
          height: 1280,
          durationMs: TOO_LONG_MS,
        },
        poster: { file: new Blob(), width: 360, height: 640 },
        frame,
        layers: [],
      })
    ).rejects.toThrow("couldn't be prepared");
    expect(publishMultipleResources).not.toHaveBeenCalled();
  });
});

describe('publishRevBatch', () => {
  beforeEach(() => {
    resetQdnResourceCaches();
  });

  // A new identifier for every Rev, as qapp-core makes them.
  function batchOps() {
    let count = 0;
    return {
      buildIdentifier: vi.fn(async () => `${PREFIX}uid${++count}`),
      buildSearchPrefix: vi.fn(async () => PREFIX),
      hashString: vi.fn(async (value: string) => `h_${value}`),
    };
  }

  function photo(extra: Partial<RevBatchItem> = {}): RevBatchItem {
    return {
      media: {
        file: new Blob(['photo'], { type: 'image/webp' }),
        type: 'image',
        mimeType: 'image/webp',
        width: 1080,
        height: 1920,
      },
      poster: {
        file: new Blob(['poster'], { type: 'image/jpeg' }),
        width: 360,
        height: 640,
      },
      frame,
      layers: [],
      ...extra,
    };
  }

  function video(durationMs = 30_000): RevBatchItem {
    return photo({
      media: {
        file: new Blob(['video'], { type: 'video/mp4' }),
        type: 'video',
        mimeType: 'video/mp4',
        width: 720,
        height: 1280,
        durationMs,
      },
    });
  }

  const resourcesOf = (publish: ReturnType<typeof vi.fn>) =>
    publish.mock.calls[0][0] as Array<Record<string, unknown>>;

  it('posts a whole set with one approval, every file before any document', async () => {
    const publishMultipleResources = vi.fn(async () => []);
    const drawn = photo({
      drawing: {
        file: new Blob(['d'], { type: 'image/png' }),
        width: 1080,
        height: 1920,
      },
      layers: [textLayer('Hi @bob')],
      likeEmoji: '🔥',
    });

    const published = await publishRevBatch({
      userName: 'alice',
      identifierOperations: batchOps(),
      publishMultipleResources,
      items: [photo(), drawn, video()],
      now: 1_790_000_000_000,
    });

    expect(publishMultipleResources).toHaveBeenCalledTimes(1);
    const resources = resourcesOf(publishMultipleResources);
    const id = (n: number) => `${PREFIX}uid${n}`;
    expect(
      resources.map((resource) => [resource.service, resource.identifier])
    ).toEqual([
      ['IMAGE', `${id(1)}_m`],
      ['IMAGE', `${id(1)}_p`],
      ['IMAGE', `${id(2)}_m`],
      ['IMAGE', `${id(2)}_p`],
      ['IMAGE', `${id(2)}_d`],
      ['VIDEO', `${id(3)}_m`],
      ['IMAGE', `${id(3)}_p`],
      ['DOCUMENT', id(1)],
      ['DOCUMENT', id(2)],
      ['DOCUMENT', id(3)],
    ]);
    const batchId = (1_790_000_000_000).toString(36);
    expect(resources.slice(7).map((resource) => resource.description)).toEqual([
      `rv1;i;6000;${batchId}.0`,
      `rv1;i;6000;${batchId}.1,~@h_bob~`,
      `rv1;v;30000;${batchId}.2`,
    ]);
    expect(resources.every((resource) => resource.name === 'alice')).toBe(true);

    expect(
      published.map(({ identifier, batchId, batchIndex }) => ({
        identifier,
        batchId,
        batchIndex,
      }))
    ).toEqual([
      { identifier: id(1), batchId, batchIndex: 0 },
      { identifier: id(2), batchId, batchIndex: 1 },
      { identifier: id(3), batchId, batchIndex: 2 },
    ]);
    expect(published[1].document).toMatchObject({
      mentions: ['bob'],
      likeEmoji: '🔥',
      drawing: { identifier: `${id(2)}_d` },
    });
    expect(published[2].document.media.type).toBe('video');
    expect(resources[7].base64).toBe(
      `b64:${JSON.stringify(published[0].document)}`
    );
  });

  it('posts one Rev just as before, with no place in a set', async () => {
    const publishMultipleResources = vi.fn(async () => []);
    const published = await publishRevBatch({
      userName: 'alice',
      identifierOperations: batchOps(),
      publishMultipleResources,
      items: [photo()],
      batchId: 'set1',
    });
    const resources = resourcesOf(publishMultipleResources);
    expect(resources.map((resource) => resource.identifier)).toEqual([
      `${PREFIX}uid1_m`,
      `${PREFIX}uid1_p`,
      `${PREFIX}uid1`,
    ]);
    expect(resources[2].description).toBe('rv1;i;6000');
    expect(published).toHaveLength(1);
    expect(published[0]).not.toHaveProperty('batchId');
    expect(published[0]).not.toHaveProperty('batchIndex');
  });

  it('reuses the identifiers and set id kept from an earlier try', async () => {
    const ops = batchOps();
    const publishMultipleResources = vi.fn(async () => []);
    const published = await publishRevBatch({
      userName: 'alice',
      identifierOperations: ops,
      publishMultipleResources,
      items: [
        photo({ identifier: `${PREFIX}kept0` }),
        photo({ identifier: `${PREFIX}kept1` }),
      ],
      batchId: 'mgd3k2x1',
    });
    expect(ops.buildIdentifier).not.toHaveBeenCalled();
    expect(published.map((rev) => rev.identifier)).toEqual([
      `${PREFIX}kept0`,
      `${PREFIX}kept1`,
    ]);
    const resources = resourcesOf(publishMultipleResources);
    expect(resources.slice(-2).map((resource) => resource.description)).toEqual(
      ['rv1;i;6000;mgd3k2x1.0', 'rv1;i;6000;mgd3k2x1.1']
    );
  });

  it('makes a new set id when the kept one is not one readers accept', async () => {
    const published = await publishRevBatch({
      userName: 'alice',
      identifierOperations: batchOps(),
      publishMultipleResources: vi.fn(async () => []),
      items: [photo(), photo()],
      batchId: 'Not An Id',
      now: 1_790_000_000_000,
    });
    expect(published[0].batchId).toBe((1_790_000_000_000).toString(36));
  });

  it('reports what it reserved, in order, before Hub is asked', async () => {
    const events: string[] = [];
    const onReserved = vi.fn(() => {
      events.push('reserved');
    });
    const publishMultipleResources = vi.fn(async () => {
      events.push('publish');
      return [];
    });
    await publishRevBatch({
      userName: 'alice',
      identifierOperations: batchOps(),
      publishMultipleResources,
      items: [photo({ identifier: `${PREFIX}kept` }), photo()],
      batchId: 'set1',
      onReserved,
    });
    expect(events).toEqual(['reserved', 'publish']);
    expect(onReserved).toHaveBeenCalledWith({
      identifiers: [`${PREFIX}kept`, `${PREFIX}uid1`],
      batchId: 'set1',
    });
  });

  it('stops the whole set before publishing when one Rev is bad', async () => {
    const publishMultipleResources = vi.fn();
    const onReserved = vi.fn();
    const attempt = publishRevBatch({
      userName: 'alice',
      identifierOperations: batchOps(),
      publishMultipleResources,
      items: [photo(), video(TOO_LONG_MS), photo()],
      onReserved,
    });
    await expect(attempt).rejects.toBeInstanceOf(RevBatchItemError);
    await expect(attempt).rejects.toMatchObject({
      revIndex: 1,
      message: "Rev 2 couldn't be prepared. Choose its photo or video again.",
    });
    expect(onReserved).not.toHaveBeenCalled();
    expect(publishMultipleResources).not.toHaveBeenCalled();
  });

  it('keeps the single-Rev message for a bad single Rev', async () => {
    await expect(
      publishRevBatch({
        userName: 'alice',
        identifierOperations: batchOps(),
        publishMultipleResources: vi.fn(),
        items: [video(TOO_LONG_MS)],
      })
    ).rejects.toMatchObject({
      revIndex: 0,
      message:
        "This Rev couldn't be prepared. Choose the photo or video again.",
    });
  });

  it('needs between one and ten Revs, and a name', async () => {
    const publishMultipleResources = vi.fn();
    const base = {
      userName: 'alice',
      identifierOperations: batchOps(),
      publishMultipleResources,
    };
    await expect(publishRevBatch({ ...base, items: [] })).rejects.toThrow(
      'Choose a photo or video to post.'
    );
    await expect(
      publishRevBatch({
        ...base,
        items: Array.from({ length: 11 }, () => photo()),
      })
    ).rejects.toThrow('A set holds up to 10 Revs.');
    await expect(
      publishRevBatch({ ...base, userName: '', items: [photo()] })
    ).rejects.toThrow('A Qortal name is required to post a Rev');
    expect(publishMultipleResources).not.toHaveBeenCalled();
  });

  it('forgets cached Rev searches even when the publish fails, then says to share again', async () => {
    const fetchResourcesResultsOnly = vi.fn(async () => []);
    const ops = batchOps();
    await searchRevRows({ fetchResourcesResultsOnly }, ops, { name: 'alice' });
    await searchRevRows({ fetchResourcesResultsOnly }, ops, { name: 'alice' });
    expect(fetchResourcesResultsOnly).toHaveBeenCalledTimes(1);

    // qapp-core rejects like this once its retry dialog is closed, whatever
    // part of the set Hub got through.
    const canceled = new Error('Canceled Publish');
    const failing = publishRevBatch({
      userName: 'alice',
      identifierOperations: ops,
      publishMultipleResources: vi.fn(async () => {
        throw canceled;
      }),
      items: [photo(), photo()],
    });
    await expect(failing).rejects.toThrow(
      "These Revs didn't all finish posting. Share again to finish them; none will be posted twice."
    );
    await expect(failing).rejects.toHaveProperty('cause', canceled);

    await searchRevRows({ fetchResourcesResultsOnly }, ops, { name: 'alice' });
    expect(fetchResourcesResultsOnly).toHaveBeenCalledTimes(2);
  });

  it('says a single Rev didn’t finish posting', async () => {
    await expect(
      publishRevBatch({
        userName: 'alice',
        identifierOperations: batchOps(),
        publishMultipleResources: vi.fn(async () => {
          throw new Error('Canceled Publish');
        }),
        items: [photo()],
      })
    ).rejects.toThrow(
      "This Rev didn't finish posting. Share again to finish it."
    );
  });
});

describe('parseRevLinkPath', () => {
  it('reads a Rev link', () => {
    expect(parseRevLinkPath('/rev/ann/REV_1')).toEqual({
      kind: 'rev',
      name: 'ann',
      identifier: 'REV_1',
    });
  });

  it('reads a reply alert link', () => {
    expect(parseRevLinkPath('/rev-reply/Bob%20Smith/REPLY_1/')).toEqual({
      kind: 'rev-reply',
      name: 'Bob Smith',
      identifier: 'REPLY_1',
    });
  });

  it('ignores other paths and broken encodings', () => {
    expect(parseRevLinkPath('/user/ann/revs')).toBeNull();
    expect(parseRevLinkPath('/rev/ann')).toBeNull();
    expect(parseRevLinkPath('/rev/ann/REV_1/extra')).toBeNull();
    expect(parseRevLinkPath('/rev/%E0%A4%A/REV_1')).toBeNull();
    expect(parseRevLinkPath('/rev/%20/REV_1')).toBeNull();
  });
});

describe('photo layers', () => {
  beforeEach(() => {
    resetQdnResourceCaches();
    qortalRequestMock.mockReset();
  });

  // A new identifier for every Rev, as qapp-core makes them.
  function batchOps() {
    let count = 0;
    return {
      buildIdentifier: vi.fn(async () => `${PREFIX}uid${++count}`),
      buildSearchPrefix: vi.fn(async () => PREFIX),
      hashString: vi.fn(async (value: string) => `h_${value}`),
    };
  }

  /** A photo layer as the editor holds it: no identifier yet. */
  function photoLayer(id: string, z: number, extra = {}): RevImageLayer {
    return {
      id,
      type: 'image',
      identifier: '',
      width: 1,
      height: 1,
      z,
      x: 540,
      y: 960,
      scale: 0.7,
      rotation: 5,
      ...extra,
    };
  }

  function picture(layerId: string, width = 1080, height = 720) {
    return {
      layerId,
      file: new Blob([`picture ${layerId}`], { type: 'image/webp' }),
      width,
      height,
    };
  }

  function rev(extra: Partial<RevBatchItem> = {}): RevBatchItem {
    return {
      media: {
        file: new Blob(['photo'], { type: 'image/webp' }),
        type: 'image',
        mimeType: 'image/webp',
        width: 1080,
        height: 1920,
      },
      poster: {
        file: new Blob(['poster'], { type: 'image/jpeg' }),
        width: 360,
        height: 640,
      },
      frame,
      layers: [],
      ...extra,
    };
  }

  const resourcesOf = (publish: ReturnType<typeof vi.fn>) =>
    publish.mock.calls[0][0] as Array<Record<string, unknown>>;

  it('publishes each photo with its Rev, files before every document, in one approval', async () => {
    const publishMultipleResources = vi.fn(async () => []);
    const id = (n: number) => `${PREFIX}uid${n}`;
    const published = await publishRevBatch({
      userName: 'alice',
      identifierOperations: batchOps(),
      publishMultipleResources,
      items: [
        rev({
          layers: [
            textLayer('On top'),
            photoLayer('front', 7),
            photoLayer('back', -3, { behind: true }),
          ],
          photos: [picture('front', 1000, 800), picture('back', 600, 900)],
        }),
        rev(),
      ],
      now: 1_790_000_000_000,
    });

    expect(publishMultipleResources).toHaveBeenCalledTimes(1);
    const resources = resourcesOf(publishMultipleResources);
    expect(
      resources.map((resource) => [resource.service, resource.identifier])
    ).toEqual([
      ['IMAGE', `${id(1)}_m`],
      ['IMAGE', `${id(1)}_p`],
      // In paint order: the one at the back first.
      ['IMAGE', `${id(1)}_i1`],
      ['IMAGE', `${id(1)}_i0`],
      ['IMAGE', `${id(2)}_m`],
      ['IMAGE', `${id(2)}_p`],
      ['DOCUMENT', id(1)],
      ['DOCUMENT', id(2)],
    ]);
    expect((resources[2].file as File).name).toBe('rev-photo.webp');
    expect(await (resources[2].file as File).text()).toBe('picture back');
    expect(await (resources[3].file as File).text()).toBe('picture front');

    // Named in the order the editor listed them, sized as published.
    const photos = published[0].document.layers.filter(
      (layer) => layer.type === 'image'
    );
    expect(photos).toEqual([
      photoLayer('back', -3, {
        behind: true,
        identifier: `${id(1)}_i1`,
        width: 600,
        height: 900,
      }),
      photoLayer('front', 7, {
        identifier: `${id(1)}_i0`,
        width: 1000,
        height: 800,
      }),
    ]);
    expect(resources[6].base64).toBe(
      `b64:${JSON.stringify(published[0].document)}`
    );
  });

  it('leaves off a photo layer without a picture, and a picture without a layer', async () => {
    const publishMultipleResources = vi.fn(async () => []);
    const [published] = await publishRevBatch({
      userName: 'alice',
      identifierOperations: batchOps(),
      publishMultipleResources,
      items: [
        rev({
          layers: [photoLayer('lost', 1), photoLayer('kept', 2)],
          photos: [picture('kept'), picture('stray')],
        }),
      ],
    });
    const id = `${PREFIX}uid1`;
    expect(published.document.layers).toEqual([
      photoLayer('kept', 2, {
        identifier: `${id}_i0`,
        width: 1080,
        height: 720,
      }),
    ]);
    expect(
      resourcesOf(publishMultipleResources).map(
        (resource) => resource.identifier
      )
    ).toEqual([`${id}_m`, `${id}_p`, `${id}_i0`, id]);
  });

  it('publishes no more than four photos for one Rev', async () => {
    const publishMultipleResources = vi.fn(async () => []);
    const ids = ['a', 'b', 'c', 'd', 'e'];
    const [published] = await publishRevBatch({
      userName: 'alice',
      identifierOperations: batchOps(),
      publishMultipleResources,
      items: [
        rev({
          layers: ids.map((layerId, z) => photoLayer(layerId, z)),
          photos: ids.map((layerId) => picture(layerId)),
        }),
      ],
    });
    expect(published.document.layers.map((layer) => layer.id)).toEqual([
      'a',
      'b',
      'c',
      'd',
    ]);
    expect(
      resourcesOf(publishMultipleResources).filter((resource) =>
        String(resource.identifier).includes('_i')
      )
    ).toHaveLength(4);
  });

  it('reads back only the photos named under the Rev itself', async () => {
    qortalRequestMock.mockResolvedValueOnce({
      version: 1,
      name: 'alice',
      createdAt: 1,
      media: {
        type: 'image',
        service: 'IMAGE',
        identifier: `${REV_ID}_m`,
        mimeType: 'image/webp',
        width: 1080,
        height: 1920,
      },
      poster: {
        service: 'IMAGE',
        identifier: `${REV_ID}_p`,
        width: 360,
        height: 640,
      },
      frame,
      durationMs: 6000,
      layers: [
        photoLayer('own', 1, { identifier: `${REV_ID}_i0`, width: 10 }),
        photoLayer('theirs', 2, { identifier: 'someone-else_i0' }),
      ],
      mentions: [],
    });
    const document = await fetchRevDocument('alice', REV_ID);
    expect(document?.layers.map((layer) => layer.id)).toEqual(['own']);
  });

  it('deletes a Rev’s photos with it', () => {
    expect(
      revResources(
        {
          name: 'alice',
          media: {
            type: 'image',
            service: 'IMAGE',
            identifier: `${REV_ID}_m`,
            mimeType: 'image/webp',
            width: 1,
            height: 1,
          },
          poster: {
            service: 'IMAGE',
            identifier: `${REV_ID}_p`,
            width: 1,
            height: 1,
          },
          layers: [
            textLayer('Hi'),
            photoLayer('p', 1, { identifier: `${REV_ID}_i0` }),
          ],
        },
        REV_ID
      )
    ).toEqual([
      { name: 'alice', service: 'DOCUMENT', identifier: REV_ID },
      { name: 'alice', service: 'IMAGE', identifier: `${REV_ID}_m` },
      { name: 'alice', service: 'IMAGE', identifier: `${REV_ID}_p` },
      { name: 'alice', service: 'IMAGE', identifier: `${REV_ID}_i0` },
    ]);
  });
});

describe('publishRevEdit', () => {
  const ops = { hashString: vi.fn(async (value: string) => `h_${value}`) };

  function photoLayer(
    id: string,
    identifier: string,
    extra: Partial<RevImageLayer> = {}
  ): RevImageLayer {
    return {
      id,
      type: 'image',
      identifier,
      width: 800,
      height: 600,
      z: 2,
      x: 540,
      y: 960,
      scale: 0.7,
      rotation: 0,
      ...extra,
    };
  }

  function published(extra: Partial<RevDocument> = {}): RevDocument {
    return {
      version: 1,
      name: 'alice',
      createdAt: 1_700_000_000_000,
      media: {
        type: 'video',
        service: 'VIDEO',
        identifier: `${REV_ID}_m`,
        mimeType: 'video/mp4',
        width: 720,
        height: 1280,
        durationMs: 30_000,
      },
      poster: {
        service: 'IMAGE',
        identifier: `${REV_ID}_p`,
        width: 360,
        height: 640,
      },
      frame,
      drawing: {
        service: 'IMAGE',
        identifier: `${REV_ID}_d`,
        width: 1080,
        height: 1920,
      },
      durationMs: 30_000,
      layers: [
        photoLayer('a', `${REV_ID}_i0`),
        photoLayer('b', `${REV_ID}_i1`),
      ],
      mentions: [],
      ...extra,
    };
  }

  const poster = {
    file: new Blob(['poster'], { type: 'image/jpeg' }),
    width: 360,
    height: 640,
  };

  it('saves over the same Rev, keeping its video, day, and place in its set', async () => {
    const publishMultipleResources = vi.fn(async () => []);
    const original = published();
    const document = await publishRevEdit({
      userName: 'alice',
      identifierOperations: ops,
      publishMultipleResources,
      item: {
        original,
        identifier: REV_ID,
        place: { batchId: 'set1', batchIndex: 2 },
        poster,
        frame: { ...frame, background: '#111111' },
        // Photo "a" kept, "b" taken off, and a new one added.
        layers: [
          photoLayer('a', `${REV_ID}_i0`),
          textLayer('Now with #news for @bob'),
          photoLayer('new', ''),
        ],
        photos: [
          {
            layerId: 'new',
            file: new Blob(['new'], { type: 'image/webp' }),
            width: 640,
            height: 480,
          },
        ],
        likeEmoji: '🔥',
      },
    });

    expect(document.createdAt).toBe(original.createdAt);
    expect(document.media).toEqual(original.media);
    // The drawing wasn't drawn on: it stays as published.
    expect(document.drawing).toEqual(original.drawing);
    expect(document.frame.background).toBe('#111111');
    expect(document.likeEmoji).toBe('🔥');
    expect(document.mentions).toEqual(['bob']);
    // The new photo takes the first name free.
    expect(
      document.layers.flatMap((layer) =>
        layer.type === 'image' ? [[layer.id, layer.identifier]] : []
      )
    ).toEqual([
      ['a', `${REV_ID}_i0`],
      ['new', `${REV_ID}_i1`],
    ]);

    expect(publishMultipleResources).toHaveBeenCalledTimes(1);
    const resources = (
      publishMultipleResources.mock.calls[0] as unknown as [
        Array<Record<string, unknown>>,
      ]
    )[0];
    // No video again: only the poster, the new photo, then the document.
    expect(
      resources.map((resource) => [
        resource.service,
        resource.identifier,
        resource.data64 ?? (resource.file ? 'file' : 'base64'),
      ])
    ).toEqual([
      ['IMAGE', `${REV_ID}_p`, 'file'],
      ['IMAGE', `${REV_ID}_i1`, 'file'],
      ['DOCUMENT', REV_ID, 'base64'],
    ]);
    const description = resources[2].description as string;
    expect(description.startsWith('rv1;v;30000;set1.2,~@h_bob~')).toBe(true);
    expect(description).toContain('news');
  });

  it('takes back the pictures it no longer uses, and replaces a redrawn drawing', async () => {
    const publishMultipleResources = vi.fn(async () => []);
    const original = published({
      layers: [
        photoLayer('a', `${REV_ID}_i0`),
        photoLayer('b', `${REV_ID}_i1`),
        photoLayer('c', `${REV_ID}_i2`),
      ],
    });
    const document = await publishRevEdit({
      userName: 'alice',
      identifierOperations: ops,
      publishMultipleResources,
      item: {
        original,
        identifier: REV_ID,
        poster,
        drawing: {
          file: new Blob(['ink'], { type: 'image/png' }),
          width: 1080,
          height: 1920,
        },
        frame,
        layers: [photoLayer('b', `${REV_ID}_i1`)],
      },
    });
    expect(document.drawing?.identifier).toBe(`${REV_ID}_d`);
    const resources = (
      publishMultipleResources.mock.calls[0] as unknown as [
        Array<Record<string, unknown>>,
      ]
    )[0];
    expect(
      resources.map((resource) => [
        resource.identifier,
        resource.data64 ?? (resource.file ? 'file' : 'base64'),
      ])
    ).toEqual([
      [`${REV_ID}_p`, 'file'],
      [`${REV_ID}_d`, 'file'],
      [`${REV_ID}_i0`, 'RA=='],
      [`${REV_ID}_i2`, 'RA=='],
      [REV_ID, 'base64'],
    ]);
  });

  it('puts a photo Rev’s picture up again with what covers it drawn in', async () => {
    const publishMultipleResources = vi.fn(async () => []);
    const original = published({
      media: {
        type: 'image',
        service: 'IMAGE',
        identifier: `${REV_ID}_m`,
        mimeType: 'image/jpeg',
        width: 1080,
        height: 1920,
      },
      durationMs: 6000,
    });
    const document = await publishRevEdit({
      userName: 'alice',
      identifierOperations: ops,
      publishMultipleResources,
      item: {
        original,
        identifier: REV_ID,
        poster,
        frame,
        layers: original.layers,
        media: {
          file: new Blob(['baked'], { type: 'image/webp' }),
          mimeType: 'image/webp',
        },
        baked: { layers: ['a', 'b'], drawing: true },
      },
    });
    expect(document.media).toEqual({
      ...original.media,
      mimeType: 'image/webp',
    });
    expect(document.baked).toEqual({ layers: ['a', 'b'], drawing: true });
    const resources = (
      publishMultipleResources.mock.calls[0] as unknown as [
        Array<Record<string, unknown>>,
      ]
    )[0];
    const picture = resources.find(
      (resource) => resource.identifier === `${REV_ID}_m`
    )!;
    expect(picture.service).toBe('IMAGE');
    expect(await (picture.file as File).text()).toBe('baked');
  });

  it('keeps what the photo holds when the edit says nothing of it', async () => {
    const publishMultipleResources = vi.fn(async () => []);
    const original = published({
      media: {
        type: 'image',
        service: 'IMAGE',
        identifier: `${REV_ID}_m`,
        mimeType: 'image/jpeg',
        width: 1080,
        height: 1920,
      },
      durationMs: 6000,
      baked: { layers: ['a'] },
    });
    const document = await publishRevEdit({
      userName: 'alice',
      identifierOperations: ops,
      publishMultipleResources,
      item: {
        original,
        identifier: REV_ID,
        poster,
        frame,
        layers: original.layers,
      },
    });
    expect(document.baked).toEqual({ layers: ['a'] });
    expect(document.media).toEqual(original.media);
  });

  it('takes the drawing off when asked', async () => {
    const publishMultipleResources = vi.fn(async () => []);
    const document = await publishRevEdit({
      userName: 'alice',
      identifierOperations: ops,
      publishMultipleResources,
      item: {
        original: published({ layers: [] }),
        identifier: REV_ID,
        poster,
        drawing: null,
        frame,
        layers: [],
      },
    });
    expect(document.drawing).toBeUndefined();
    const resources = (
      publishMultipleResources.mock.calls[0] as unknown as [
        Array<Record<string, unknown>>,
      ]
    )[0];
    expect(resources.map((resource) => resource.identifier)).toEqual([
      `${REV_ID}_p`,
      `${REV_ID}_d`,
      REV_ID,
    ]);
    expect(resources[1].data64).toBe('RA==');
  });

  it("refuses someone else's Rev, and says when Hub didn't finish", async () => {
    const publishMultipleResources = vi.fn(async () => {
      throw new Error('Canceled Publish');
    });
    const item = {
      original: published(),
      identifier: REV_ID,
      poster,
      frame,
      layers: [],
    };
    await expect(
      publishRevEdit({
        userName: 'mallory',
        identifierOperations: ops,
        publishMultipleResources,
        item,
      })
    ).rejects.toThrow('Only your own Revs can be edited.');
    expect(publishMultipleResources).not.toHaveBeenCalled();
    await expect(
      publishRevEdit({
        userName: 'alice',
        identifierOperations: ops,
        publishMultipleResources,
        item,
      })
    ).rejects.toThrow(
      "This Rev didn't finish saving. Save again to finish it."
    );
  });
});
