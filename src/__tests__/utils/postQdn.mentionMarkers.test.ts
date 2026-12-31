import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { publishPost, publishReply, updatePost } from '../../utils/postQdn';
import { resetNameOwners } from '../../utils/mentionMarkers';

vi.mock('qapp-core', () => ({
  // A SuperLike's emoji is past what btoa takes on its own.
  objectToBase64: async (value: unknown) =>
    btoa(
      String.fromCharCode(...new TextEncoder().encode(JSON.stringify(value)))
    ),
  EnumCollisionStrength: { HIGH: 14 },
  QortalMetadata: {},
}));

const OWNERS: Record<string, string> = {
  alice: 'QALICE',
  bob: 'QBOB',
  'Q-Tube': 'QTUBE',
  MySite: 'QSITE',
};

const hashString = async (value: string) => `hash-${value}`;

/** The description the publish gave the post or reply itself. */
function descriptionOf(
  publishMultipleResources: ReturnType<typeof vi.fn>,
  identifier: string
): string {
  const resources = publishMultipleResources.mock.calls[0][0] as Array<{
    identifier?: string;
    description?: string;
  }>;
  return (
    resources.find((item) => item.identifier === identifier)?.description || ''
  );
}

beforeEach(() => {
  resetNameOwners();
  vi.stubGlobal(
    'fetch',
    vi.fn(async (url: string) => {
      const owner = OWNERS[decodeURIComponent(url.replace('/names/', ''))];
      return owner
        ? new Response(JSON.stringify({ owner }), { status: 200 })
        : new Response('', { status: 404 });
    })
  );
});

afterEach(() => {
  vi.unstubAllGlobals();
});

describe('mention marks in what Torq publishes', () => {
  it('marks a post for the person, Q-App and website it mentions', async () => {
    const publishMultipleResources = vi.fn(async () => undefined);
    const identifier = await publishPost({
      text: 'Hey @bob try qortal://APP/Q-Tube and qortal://WEBSITE/MySite #qortal',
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

    const description = descriptionOf(publishMultipleResources, identifier);
    expect(description).toContain('~@hash-bob~');
    expect(description).toContain('~qapp@hash-QTUBE~');
    expect(description).toContain('~web@hash-QSITE~');
    expect(description).toContain('qortal');
  });

  it('marks the person in a plain reply as before', async () => {
    const publishMultipleResources = vi.fn(async () => undefined);
    const identifier = await publishReply({
      text: '@alice look at qortal://WEBSITE/MySite',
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

    const description = descriptionOf(publishMultipleResources, identifier);
    expect(description).toContain('~@hash-alice~');
    expect(description).toContain('~web@hash-QSITE~');
    expect(description).toContain('~rplyhash-bob~');
  });

  it('marks someone else than the person a reply answers', async () => {
    const publishMultipleResources = vi.fn(async () => undefined);
    const identifier = await publishReply({
      text: '@bob agreed, @alice should see this',
      media: [],
      identifierOperations: {
        buildIdentifier: async () => 'REPLY_2',
        hashString,
      },
      addNewResources: vi.fn(),
      userName: 'carol',
      replyToPostIdentifier: 'POST_1',
      replyToPostName: 'bob',
      publishMultipleResources,
    });

    const description = descriptionOf(publishMultipleResources, identifier);
    expect(description).toContain('~@hash-alice~');
    expect(description).toContain('~rplyhash-bob~');
    expect(description).not.toContain('~@hash-bob~');
  });

  it('keeps a reply’s marks when it is edited', async () => {
    const publishMultipleResources = vi.fn(async () => undefined);
    await updatePost(
      'carol',
      'REPLY_2',
      '@bob agreed, @alice should see this',
      { hashString },
      vi.fn(),
      {
        qortalMetadata: {
          name: 'carol',
          identifier: 'REPLY_2',
          service: 'DOCUMENT',
          size: 1,
          created: 1,
        },
        data: {
          text: '@bob agreed',
          timestamp: 1,
          name: 'carol',
          location: { name: 'bob', identifier: 'POST_1', service: 'DOCUMENT' },
        },
      },
      publishMultipleResources,
      []
    );

    const description = descriptionOf(publishMultipleResources, 'REPLY_2');
    expect(description).toContain('~@hash-alice~');
    expect(description).toContain('~rplyhash-bob~');
    expect(description).not.toContain('~@hash-bob~');
  });

  it('gives a SuperLike’s message its own mark, past the post’s author', async () => {
    const publishMultipleResources = vi.fn(async () => undefined);
    const identifier = await publishReply({
      text: '@bob amazing! @alice open qortal://APP/Q-Tube',
      media: [],
      identifierOperations: {
        buildIdentifier: async () => 'REPLY_SL',
        hashString,
      },
      addNewResources: vi.fn(),
      userName: 'carol',
      replyToPostIdentifier: 'POST_1',
      replyToPostName: 'bob',
      publishMultipleResources,
      extraData: {
        superLike: {
          signature: 'SIG',
          emoji: '🔥',
          amount: 5,
          identifier: 'SL_1',
        },
      },
      notifyParent: false,
    });

    const description = descriptionOf(publishMultipleResources, identifier);
    expect(description).toContain('~sl@hash-alice~');
    expect(description).toContain('~qapp@hash-QTUBE~');
    expect(description).not.toContain('~@');
    expect(description).not.toContain('~rply');
  });
});
