import { describe, expect, it, vi } from 'vitest';
import { publishReply } from '../../utils/postQdn';
import { ENTITY_REPLY } from '../../constants/qdn';

vi.mock('qapp-core', () => ({
  objectToBase64: async (value: unknown) => btoa(JSON.stringify(value)),
  EnumCollisionStrength: { HIGH: 14 },
  QortalMetadata: {},
}));

describe('publishReply Quitter shape', () => {
  it('parents a nested reply on the immediate post, not the conversation root', async () => {
    const publishMultipleResources = vi.fn(async () => undefined);
    const addNewResources = vi.fn();
    const buildIdentifier = vi.fn(
      async (entity: string, parentId: string) => `${entity}_${parentId}_xyz`
    );

    const identifier = await publishReply({
      text: 'Nested from Torq',
      media: [],
      identifierOperations: {
        buildIdentifier,
        hashString: async (value: string) => `hash-${value}`,
      },
      addNewResources,
      userName: 'carol',
      replyToPostIdentifier: 'REPLY_A',
      replyToPostName: 'bob',
      publishMultipleResources,
    });

    expect(buildIdentifier).toHaveBeenCalledWith(ENTITY_REPLY, 'REPLY_A');
    expect(identifier).toBe('REPLY_REPLY_A_xyz');

    const resources = publishMultipleResources.mock.calls[0][0];
    const replyResource = resources.find(
      (item: { identifier?: string }) => item.identifier === identifier
    );
    const reply = JSON.parse(atob(replyResource.base64));
    expect(reply.location).toEqual({
      name: 'bob',
      identifier: 'REPLY_A',
      service: 'DOCUMENT',
    });
    expect(replyResource.description).toContain('~rplyhash-bob~');
    expect(addNewResources).toHaveBeenCalledWith(
      'replies-REPLY_A',
      expect.any(Array)
    );
  });
});
