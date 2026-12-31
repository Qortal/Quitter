import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { publishPost, publishReply, updatePost } from '../../utils/postQdn';
import { resetNameOwners } from '../../utils/mentionMarkers';

vi.mock('qapp-core', () => ({
  objectToBase64: async (value: unknown) =>
    btoa(
      String.fromCharCode(...new TextEncoder().encode(JSON.stringify(value)))
    ),
  EnumCollisionStrength: { HIGH: 14 },
  QortalMetadata: {},
}));

const hashString = async (value: string) => `hash-${value}`;

function descriptionOf(
  publishMultipleResources: ReturnType<typeof vi.fn>,
  identifier: string
): string | undefined {
  const resources = publishMultipleResources.mock.calls[0][0] as Array<{
    identifier?: string;
    description?: string;
  }>;
  return resources.find((item) => item.identifier === identifier)?.description;
}

beforeEach(() => {
  resetNameOwners();
  vi.stubGlobal(
    'fetch',
    vi.fn(async () => new Response('', { status: 404 }))
  );
});

afterEach(() => {
  vi.unstubAllGlobals();
});

describe('the words of a post in its description, for search', () => {
  it('puts a post’s text after its hashtags', async () => {
    const publishMultipleResources = vi.fn(async () => undefined);
    const identifier = await publishPost({
      text: 'This is our last Chance (Omid Mouazzen) #film',
      media: [],
      identifierOperations: {
        buildIdentifier: async () => 'POST_1',
        hashString,
      },
      addNewResources: vi.fn(),
      userName: 'alice',
      publishMultipleResources,
      updateNewResources: vi.fn(),
    });

    expect(descriptionOf(publishMultipleResources, identifier)).toBe(
      '~#film~\nThis is our last Chance (Omid Mouazzen) #film'
    );
  });

  it('gives a post of plain words a description too', async () => {
    const publishMultipleResources = vi.fn(async () => undefined);
    const identifier = await publishPost({
      text: 'Good morning everyone',
      media: [],
      identifierOperations: {
        buildIdentifier: async () => 'POST_2',
        hashString,
      },
      addNewResources: vi.fn(),
      userName: 'alice',
      publishMultipleResources,
      updateNewResources: vi.fn(),
    });

    expect(descriptionOf(publishMultipleResources, identifier)).toBe(
      'Good morning everyone'
    );
  });

  it('puts a reply’s text after its reply mark', async () => {
    const publishMultipleResources = vi.fn(async () => undefined);
    const identifier = await publishReply({
      text: 'Great subtitles, thanks',
      media: [],
      identifierOperations: {
        buildIdentifier: async () => 'REPLY_1',
        hashString,
      },
      addNewResources: vi.fn(),
      userName: 'carol',
      replyToPostIdentifier: 'POST_1',
      replyToPostName: 'bob',
      publishMultipleResources,
    });

    expect(descriptionOf(publishMultipleResources, identifier)).toBe(
      '~rplyhash-bob~\nGreat subtitles, thanks'
    );
  });

  it('puts the new text in when a post is edited', async () => {
    const publishMultipleResources = vi.fn(async () => undefined);
    await updatePost(
      'alice',
      'POST_1',
      'Edited words here',
      { hashString },
      vi.fn(),
      {
        qortalMetadata: {
          name: 'alice',
          identifier: 'POST_1',
          service: 'DOCUMENT',
          size: 1,
          created: 1,
        },
        data: { text: 'Old words', timestamp: 1, name: 'alice' },
      },
      publishMultipleResources,
      []
    );

    expect(descriptionOf(publishMultipleResources, 'POST_1')).toBe(
      'Edited words here'
    );
  });
});
