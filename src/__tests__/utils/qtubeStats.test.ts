import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';

const qortalRequest = vi.fn();

vi.mock('qapp-core', () => ({
  hashWordWithoutPublicSalt: async (word: string) =>
    word.endsWith('jay') ? 'LIKEHASHxxxxxxxxxxxx' : 'ggyhmFrFgwxipY1YMKUd',
  objectToBase64: async (value: unknown) => btoa(JSON.stringify(value)),
}));

import {
  QTUBE_HASHED_LIKES_SINCE,
  forgetQTubeVideoStats,
  formatQort,
  formatVideoDuration,
  loadQTubeSuperLikeMessage,
  loadQTubeVideoStats,
  publishQTubeLike,
  qtubeLikeIdentifiers,
  qtubeSuperLikePrefixes,
  readQTubeLikeType,
  readSuperLikeSignature,
  qtubeSuperLikeStillCounts,
  sendQTubeSuperLike,
  superLikeRowSignature,
} from '../../utils/qtubeStats';

const VIDEO = 'qtube_vid_qortal-meetup-feedback-video_OIc02X_metadata';
const SIG_A =
  '3Xod1QPKeL41ZzsnS6PtszrdN7UdMJNFE9KN8prqTSn19gzjuqqZLWWbiarsgwj5zeWUk6r2xdBCU8cuqrJXWxJg';
const SIG_B =
  '22KvBDwQT9s55HqrdCvozUwwY1T2K4xnQBxHG9kEd7t92xf2dHvsrsKC9xmnpBu3ezBQfNhzCLSA9BUZ9rMuKwxh';
const SIG_OTHER =
  '5LK9HkYc8Q3BjryXMKSgx5RDbMRg6RSgSvgR7KLuSbN4sF4utpTn8jJQmk3mMVApzJcJdxwoKA59M2Xzy7P916MC';
const SIG_LATE =
  '4tRLvvpHNE6uSWkY5c3S14Egj4KCeFDcVWMUrveJs6ahuU5Dgkhq3XP8MGvXcforReeJZXKq5JPRtobfhZGXQ8KV';

describe('Q-Tube identifiers', () => {
  it('names likes by prefix before October 2025 and by hash after', async () => {
    await expect(
      qtubeLikeIdentifiers('jay', VIDEO, QTUBE_HASHED_LIKES_SINCE - 1)
    ).resolves.toEqual(['qtube_like_qtube_vid_qortal-meetup-feedback-video_']);
    await expect(
      qtubeLikeIdentifiers('jay', VIDEO, QTUBE_HASHED_LIKES_SINCE)
    ).resolves.toEqual(['LIKEHASHxxxxxxxxxxxx']);
    await expect(qtubeLikeIdentifiers('jay', VIDEO, null)).resolves.toEqual([
      'LIKEHASHxxxxxxxxxxxx',
      'qtube_like_qtube_vid_qortal-meetup-feedback-video_',
    ]);
  });

  it('searches older SuperLike names only for older videos', async () => {
    await expect(
      qtubeSuperLikePrefixes(VIDEO, 1_700_000_000_000)
    ).resolves.toEqual([
      'qtube_superlike_ggyhmFrFgwxipY1YMKUd_',
      'qtube_superlike_qtube_vid_qortal-meetup-feedback-video__',
    ]);
    await expect(
      qtubeSuperLikePrefixes(VIDEO, 1_790_000_000_000)
    ).resolves.toEqual(['qtube_superlike_ggyhmFrFgwxipY1YMKUd_']);
  });

  it('reads every like value Q-Tube has written', () => {
    expect(readQTubeLikeType('{"likeType":1}')).toBe(1);
    expect(readQTubeLikeType('{"likeType":"LIKE"}')).toBe(1);
    expect(readQTubeLikeType('{"likeType":-1}')).toBe(-1);
    expect(readQTubeLikeType('{"likeType":"DISLIKE"}')).toBe(-1);
    expect(readQTubeLikeType('{"likeType":"NEUTRAL"}')).toBe(0);
    expect(readQTubeLikeType('{"likeType":0}')).toBe(0);
    expect(readQTubeLikeType('not json')).toBe(0);
  });

  it('takes the payment signature from a SuperLike description', () => {
    expect(
      readSuperLikeSignature(
        `**sig:${SIG_B};FOR096:ABC-DEV_qtube_sl;nm:ABC-DEV**`
      )
    ).toBe(SIG_B);
    expect(readSuperLikeSignature('**FOR096:x**')).toBeNull();
  });

  it('formats QORT totals and durations', () => {
    expect(formatQort(10)).toBe('10');
    expect(formatQort(12.5)).toBe('12.5');
    expect(formatQort(0.25)).toBe('0.25');
    expect(formatQort(1500)).toBe('1.5k');
    expect(formatVideoDuration(75)).toBe('1:15');
    expect(formatVideoDuration(3725)).toBe('1:02:05');
    expect(formatVideoDuration(0)).toBe('');
  });
});

describe('loadQTubeVideoStats', () => {
  const fetchMock = vi.fn();
  const created = 1_790_000_000_000;

  beforeEach(() => {
    fetchMock.mockReset();
    vi.stubGlobal('fetch', fetchMock);
  });

  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('counts likes, the viewer like, and SuperLikes Q-Tube would accept', async () => {
    const likeId = 'LIKEHASHxxxxxxxxxxxx';
    const likeBodies: Record<string, string> = {
      Ada: '{"likeType":"LIKE"}',
      Bob: '{"likeType":1}',
      Cy: '{"likeType":"DISLIKE"}',
      Carol: '{"likeType":"LIKE"}',
      Dee: '{"likeType":"NEUTRAL"}',
    };
    const superLikeRow = (name: string, sig: string, at: number) => ({
      name,
      identifier: `qtube_superlike_ggyhmFrFgwxipY1YMKUd_${name}0000`,
      created: at,
      metadata: { description: `**sig:${sig};FOR096:jay_qtube_sl;nm:jay**` },
    });
    const payment = (recipient: string, amount: string) => ({
      type: 'PAYMENT',
      recipient,
      amount,
      timestamp: created,
    });
    fetchMock.mockImplementation(async (url: string) => {
      const json = (value: unknown) => ({
        ok: true,
        json: async () => value,
        text: async () => JSON.stringify(value),
      });
      if (url.startsWith('/arbitrary/resources/search')) {
        const params = new URLSearchParams(url.split('?')[1]);
        if (params.get('service') === 'DOCUMENT') {
          return json([{ identifier: VIDEO, created }]);
        }
        if (params.get('service') === 'CHAIN_COMMENT') {
          return json([
            ...Object.keys(likeBodies).map((name) => ({
              name,
              identifier: likeId,
            })),
            // The core matches identifiers as substrings.
            { name: 'Eve', identifier: `x${likeId}` },
          ]);
        }
        return json([
          superLikeRow('Fan', SIG_A, created + 5_000),
          superLikeRow('Fan2', SIG_OTHER, created + 5_000),
          // Published ten minutes after its payment.
          superLikeRow('Fan3', SIG_LATE, created + 10 * 60_000),
          superLikeRow('Fan4', SIG_B, created + 1_000),
        ]);
      }
      if (url.startsWith('/arbitrary/CHAIN_COMMENT/')) {
        const name = decodeURIComponent(url.split('/')[3]);
        return { ok: true, text: async () => likeBodies[name] };
      }
      if (url === '/names/jay') return json({ owner: 'QOwner' });
      if (url === `/transactions/signature/${SIG_A}`)
        return json(payment('QOwner', '10'));
      if (url === `/transactions/signature/${SIG_B}`)
        return json(payment('QOwner', '2'));
      if (url === `/transactions/signature/${SIG_OTHER}`)
        return json(payment('QSomeoneElse', '50'));
      if (url === `/transactions/signature/${SIG_LATE}`)
        return json(payment('QOwner', '5'));
      return { ok: false, json: async () => null, text: async () => '' };
    });

    await expect(loadQTubeVideoStats('jay', VIDEO, 'Carol')).resolves.toEqual({
      likes: 3,
      likers: ['Ada', 'Bob', 'Carol'],
      likesCapped: false,
      viewerLiked: true,
      likeIdentifier: likeId,
      superLikes: 2,
      superLikeQort: 12,
      superLikers: [
        {
          name: 'Fan',
          identifier: 'qtube_superlike_ggyhmFrFgwxipY1YMKUd_Fan0000',
          amount: 10,
          created: created + 5_000,
        },
        {
          name: 'Fan4',
          identifier: 'qtube_superlike_ggyhmFrFgwxipY1YMKUd_Fan40000',
          amount: 2,
          created: created + 1_000,
        },
      ],
    });
  });

  it('counts a SuperLike whose description has not reached the node from its body', async () => {
    const payment = {
      type: 'PAYMENT',
      recipient: 'QOwner',
      amount: '3',
      timestamp: created,
    };
    fetchMock.mockImplementation(async (url: string) => {
      const json = (value: unknown) => ({
        ok: true,
        json: async () => value,
        text: async () => JSON.stringify(value),
      });
      if (url.startsWith('/arbitrary/resources/search')) {
        const params = new URLSearchParams(url.split('?')[1]);
        if (params.get('service') === 'DOCUMENT') {
          return json([{ identifier: VIDEO, created }]);
        }
        if (params.get('service') === 'CHAIN_COMMENT') return json([]);
        return json([
          // Made up: no metadata yet, but a body that holds the payment.
          {
            name: 'Quiet',
            identifier: 'qtube_superlike_ggyhmFrFgwxipY1YMKUd_Quiet00',
            created: created + 30_000,
            size: 410,
          },
          // Too small to hold anything: a deleted one.
          {
            name: 'Gone',
            identifier: 'qtube_superlike_ggyhmFrFgwxipY1YMKUd_Gone000',
            created: created + 30_000,
            size: 32,
          },
        ]);
      }
      if (url === '/arbitrary/BLOG_COMMENT/Quiet/qtube_superlike_ggyhmFrFgwxipY1YMKUd_Quiet00') {
        return json({ comment: 'Nice', transactionReference: SIG_A });
      }
      if (url === '/names/jay') return json({ owner: 'QOwner' });
      if (url === `/transactions/signature/${SIG_A}`) return json(payment);
      return { ok: false, json: async () => null, text: async () => '' };
    });

    forgetQTubeVideoStats('jay', VIDEO);
    const stats = await loadQTubeVideoStats('jay', VIDEO, 'Carol');
    expect(stats.superLikes).toBe(1);
    expect(stats.superLikeQort).toBe(3);
    expect(stats.superLikers.map((item) => item.name)).toEqual(['Quiet']);
    expect(fetchMock).not.toHaveBeenCalledWith(
      expect.stringContaining('/arbitrary/BLOG_COMMENT/Gone/')
    );
  });

  it('reads a row’s signature from its description before its body', async () => {
    await expect(
      superLikeRowSignature({
        name: 'a',
        identifier: 'qtube_superlike_x',
        size: 400,
        metadata: { description: `**sig:${SIG_B};FOR096:jay_qtube_sl;nm:jay**` },
      })
    ).resolves.toBe(SIG_B);
    expect(fetchMock).not.toHaveBeenCalled();
    // A description without a signature is not a SuperLike at all.
    await expect(
      superLikeRowSignature({
        name: 'a',
        identifier: 'qtube_superlike_y',
        size: 400,
        metadata: { description: 'hello' },
      })
    ).resolves.toBeNull();
  });

  it('reads a SuperLike message once and keeps it', async () => {
    fetchMock.mockResolvedValue({
      ok: true,
      text: async () =>
        JSON.stringify({ comment: '  Great talk!  ', transactionReference: SIG_A }),
    });
    await expect(
      loadQTubeSuperLikeMessage('Fan', 'qtube_superlike_x_msg1')
    ).resolves.toBe('Great talk!');
    await expect(
      loadQTubeSuperLikeMessage('Fan', 'qtube_superlike_x_msg1')
    ).resolves.toBe('Great talk!');
    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(fetchMock).toHaveBeenCalledWith(
      '/arbitrary/BLOG_COMMENT/Fan/qtube_superlike_x_msg1'
    );

    fetchMock.mockResolvedValue({
      ok: true,
      text: async () => JSON.stringify({ transactionReference: SIG_B }),
    });
    await expect(
      loadQTubeSuperLikeMessage('Fan', 'qtube_superlike_x_msg2')
    ).resolves.toBe('');
  });
});

describe('writing likes and SuperLikes', () => {
  const fetchMock = vi.fn();

  beforeEach(() => {
    qortalRequest.mockReset();
    fetchMock.mockReset();
    vi.stubGlobal('qortalRequest', qortalRequest);
    vi.stubGlobal('fetch', fetchMock);
  });

  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('publishes a like and its undo the way Q-Tube does', async () => {
    await publishQTubeLike('Carol', 'LIKEHASHxxxxxxxxxxxx', true);
    await publishQTubeLike('Carol', 'LIKEHASHxxxxxxxxxxxx', false);
    expect(qortalRequest).toHaveBeenNthCalledWith(1, {
      action: 'PUBLISH_QDN_RESOURCE',
      name: 'Carol',
      service: 'CHAIN_COMMENT',
      identifier: 'LIKEHASHxxxxxxxxxxxx',
      data64: btoa('{"likeType":"LIKE"}'),
      title: '',
      filename: 'like_metadata.json',
    });
    expect(qortalRequest.mock.calls[1][0].data64).toBe(
      btoa('{"likeType":"NEUTRAL"}')
    );
  });

  it('pays the channel owner, then publishes the SuperLike comment', async () => {
    fetchMock.mockResolvedValue({
      ok: true,
      json: async () => ({ owner: 'QOwner' }),
    });
    qortalRequest.mockImplementation(async (request: { action: string }) =>
      request.action === 'SEND_COIN' ? { signature: SIG_A } : true
    );

    await expect(
      sendQTubeSuperLike({
        viewer: 'Carol',
        channel: 'jay',
        metadataIdentifier: VIDEO,
        amount: 5,
        comment: 'Great talk',
      })
    ).resolves.toBe(SIG_A);

    expect(qortalRequest).toHaveBeenNthCalledWith(1, {
      action: 'SEND_COIN',
      coin: 'QORT',
      recipient: 'QOwner',
      amount: 5,
    });
    const publish = qortalRequest.mock.calls[1][0];
    expect(publish).toMatchObject({
      action: 'PUBLISH_QDN_RESOURCE',
      name: 'Carol',
      service: 'BLOG_COMMENT',
      title: '',
      description: `**sig:${SIG_A};FOR096:jay_qtube_sl;nm:jay**`,
      tag1: 'qtube_superlike_',
      filename: 'superlike_metadata.json',
    });
    expect(publish.identifier).toMatch(
      /^qtube_superlike_ggyhmFrFgwxipY1YMKUd_[A-Za-z0-9]{7}$/
    );
    expect(JSON.parse(atob(publish.data64))).toMatchObject({
      comment: 'Great talk',
      transactionReference: SIG_A,
      notificationInformation: {
        name: 'jay',
        identifier: VIDEO,
        for: 'jay_qtube_sl',
      },
    });
  });

  it('keeps the payment the moment it goes, and finishes with it without paying again', async () => {
    fetchMock.mockResolvedValue({
      ok: true,
      json: async () => ({ owner: 'QOwner' }),
    });
    qortalRequest.mockImplementation(async (request: { action: string }) => {
      if (request.action === 'SEND_COIN') return { signature: SIG_A };
      throw new Error('User declined request');
    });
    const onPaid = vi.fn();
    const stages: string[] = [];

    await expect(
      sendQTubeSuperLike(
        {
          viewer: 'Carol',
          channel: 'jay',
          metadataIdentifier: VIDEO,
          amount: 5,
          comment: 'Great talk',
        },
        { onPaid, onStage: (stage) => stages.push(stage) }
      )
    ).rejects.toThrow();
    expect(stages).toEqual(['paying', 'publishing']);
    expect(onPaid).toHaveBeenCalledTimes(1);
    const paid = onPaid.mock.calls[0][0];
    expect(paid).toMatchObject({ signature: SIG_A, amount: 5 });

    // The next try only publishes, with the same signature.
    qortalRequest.mockReset();
    qortalRequest.mockResolvedValue(true);
    await expect(
      sendQTubeSuperLike({
        viewer: 'Carol',
        channel: 'jay',
        metadataIdentifier: VIDEO,
        amount: 50,
        comment: 'Great talk',
        paid,
      })
    ).resolves.toBe(SIG_A);
    expect(qortalRequest).toHaveBeenCalledTimes(1);
    expect(qortalRequest.mock.calls[0][0]).toMatchObject({
      action: 'PUBLISH_QDN_RESOURCE',
      description: `**sig:${SIG_A};FOR096:jay_qtube_sl;nm:jay**`,
    });
    expect(
      qortalRequest.mock.calls.some(
        ([request]) => (request as { action: string }).action === 'SEND_COIN'
      )
    ).toBe(false);
  });

  it('refuses a second SuperLike on a video while the first waits for Hub', async () => {
    fetchMock.mockResolvedValue({
      ok: true,
      json: async () => ({ owner: 'QOwner' }),
    });
    let release: (value: unknown) => void = () => undefined;
    qortalRequest.mockImplementation(
      () => new Promise((resolve) => (release = resolve))
    );
    const first = sendQTubeSuperLike({
      viewer: 'Carol',
      channel: 'jay',
      metadataIdentifier: VIDEO,
      amount: 2,
    });
    await vi.waitFor(() => expect(qortalRequest).toHaveBeenCalledTimes(1));
    await expect(
      sendQTubeSuperLike({
        viewer: 'Carol',
        channel: 'jay',
        metadataIdentifier: VIDEO,
        amount: 2,
      })
    ).rejects.toThrow(/still waiting for Hub/);
    expect(qortalRequest).toHaveBeenCalledTimes(1);
    release({ error: 'Declined' });
    await expect(first).rejects.toThrow();
  });

  it('says whether a payment can still count: 3 minutes', () => {
    const paidAt = 1_000_000;
    expect(qtubeSuperLikeStillCounts(paidAt, paidAt + 179_999)).toBe(true);
    expect(qtubeSuperLikeStillCounts(paidAt, paidAt + 180_000)).toBe(false);
  });

  it('does not publish a SuperLike when the payment fails', async () => {
    fetchMock.mockResolvedValue({
      ok: true,
      json: async () => ({ owner: 'QOwner' }),
    });
    qortalRequest.mockResolvedValue({ error: 'Insufficient balance' });

    await expect(
      sendQTubeSuperLike({
        viewer: 'Carol',
        channel: 'jay',
        metadataIdentifier: VIDEO,
        amount: 1,
      })
    ).rejects.toThrow('Insufficient balance');
    expect(qortalRequest).toHaveBeenCalledTimes(1);
  });
});
