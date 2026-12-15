import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { publishPost } from '../../utils/postQdn';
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

function bodyOf(publishMultipleResources: ReturnType<typeof vi.fn>) {
  const [resource] = publishMultipleResources.mock.calls[0][0] as Array<{
    data64?: string;
    base64?: string;
  }>;
  const encoded = String(resource.data64 ?? resource.base64);
  return JSON.parse(
    new TextDecoder().decode(
      Uint8Array.from(atob(encoded), (ch) => ch.charCodeAt(0))
    )
  );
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

const publish = (extra: Record<string, unknown>) => {
  const publishMultipleResources = vi.fn(async () => undefined);
  return publishPost({
    text: 'Read the comments on this',
    media: [],
    identifierOperations: {
      buildIdentifier: async () => 'POST_1',
      hashString,
    },
    addNewResources: vi.fn(),
    userName: 'alice',
    publishMultipleResources,
    updateNewResources: vi.fn(),
    ...extra,
  }).then(() => bodyOf(publishMultipleResources));
};

describe('a post that brings an item’s conversation in', () => {
  it('names the conversation in its body', async () => {
    const body = await publish({
      conversation: { subject: 'DOCUMENT:bob\nqshare_1_metadata', publisher: 'Bob' },
    });
    expect(body.conversation).toEqual({
      subject: 'DOCUMENT:bob\nqshare_1_metadata',
      publisher: 'Bob',
    });
  });

  it('leaves it out when there is none', async () => {
    const body = await publish({ conversation: undefined });
    expect(body).not.toHaveProperty('conversation');
  });

  it('says so when the writer left a card’s comments out', async () => {
    // Readers then don't take them from the post's links either.
    const body = await publish({ conversation: null });
    expect(body).toHaveProperty('conversation', null);
  });
});
