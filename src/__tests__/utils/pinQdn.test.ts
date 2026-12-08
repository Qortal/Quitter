import { describe, it, expect, vi, beforeEach } from 'vitest';

vi.mock('qapp-core', () => ({
  EnumCollisionStrength: { HIGH: 'HIGH', LOW: 'LOW' },
  objectToBase64: vi.fn(async (value: unknown) => `b64:${JSON.stringify(value)}`),
}));

const qortalRequestMock = vi.fn();
(globalThis as any).qortalRequest = qortalRequestMock;

import {
  buildPinIdentifier,
  fetchPinnedPost,
  pinPost,
  unpinPost,
} from '../../utils/pinQdn';

const makeOps = (pinHash = 'PIN_HASH') => ({
  hashString: vi.fn(async (input: string) =>
    input === 'pin' ? pinHash : `${input}_HASH`
  ),
});

describe('pinQdn', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('builds a stable pin identifier from the pin entity', async () => {
    const ops = makeOps();
    await expect(buildPinIdentifier(ops)).resolves.toBe('PIN_HASH');
    expect(ops.hashString).toHaveBeenCalledWith('pin', 'HIGH');
  });

  it('publishes a pin for the current user', async () => {
    const ops = makeOps();
    qortalRequestMock.mockResolvedValueOnce(true);

    await pinPost('POST_1', 'alice', 'alice', ops);

    expect(qortalRequestMock).toHaveBeenCalledWith({
      action: 'PUBLISH_QDN_RESOURCE',
      service: 'DOCUMENT',
      name: 'alice',
      identifier: 'PIN_HASH',
      data64: 'b64:{"postIdentifier":"POST_1","postName":"alice"}',
    });
  });

  it('rejects pinning someone else\'s post', async () => {
    await expect(pinPost('POST_1', 'bob', 'alice', makeOps())).rejects.toThrow(
      'You can only pin your own posts'
    );
    expect(qortalRequestMock).not.toHaveBeenCalled();
  });

  it('reads a pinned post from QDN', async () => {
    qortalRequestMock.mockResolvedValueOnce({
      postIdentifier: 'POST_1',
      postName: 'alice',
    });

    await expect(fetchPinnedPost('alice', makeOps())).resolves.toEqual({
      postIdentifier: 'POST_1',
      postName: 'alice',
    });
  });

  it('returns null when the pin resource is missing', async () => {
    qortalRequestMock.mockRejectedValueOnce(new Error('not found'));
    await expect(fetchPinnedPost('alice', makeOps())).resolves.toBeNull();
  });

  it('unpins by deleting the pin resource', async () => {
    const deleteResource = vi.fn(async () => true);
    await unpinPost('alice', makeOps(), deleteResource);
    expect(deleteResource).toHaveBeenCalledWith([
      {
        name: 'alice',
        service: 'DOCUMENT',
        identifier: 'PIN_HASH',
      },
    ]);
  });
});
