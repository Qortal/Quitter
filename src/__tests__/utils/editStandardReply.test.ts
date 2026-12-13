import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
vi.mock('qapp-core', () => ({}));
import {
  canDeleteStandardReply,
  deleteStandardReply,
  loadStandardReplyText,
  rewriteBlogComment,
  saveStandardReplyText,
  standardReplyKind,
} from '../../utils/editStandardReply';
import { loadQTubeSuperLikeMessage } from '../../utils/qtubeStats';

const SUPER_LIKE = 'qtube_superlike_abcdefghijklmnopqrst_1234567';
const COMMENT = 'qc_v1_qtube_abcdefghij_xyz';
const SIG_DESCRIPTION = '**sig:SIG123;FOR096:Chan_qtube_sl;nm:Chan**';

let files: Record<string, string> = {};
let rows: unknown[] = [];
const request = vi.fn(async (_params: Record<string, unknown>) => true);

beforeEach(() => {
  files = {};
  rows = [];
  request.mockClear();
  (globalThis as unknown as { qortalRequest: unknown }).qortalRequest = request;
  vi.stubGlobal(
    'fetch',
    vi.fn(async (url: string) => {
      if (url.startsWith('/arbitrary/resources/search?')) {
        return new Response(JSON.stringify(rows), { status: 200 });
      }
      const file = files[decodeURIComponent(url)];
      return file === undefined
        ? new Response('', { status: 404 })
        : new Response(file, { status: 200 });
    })
  );
});

afterEach(() => {
  vi.unstubAllGlobals();
  delete (globalThis as unknown as { qortalRequest?: unknown }).qortalRequest;
});

const published = () =>
  request.mock.calls.map(([params]) => params as Record<string, unknown>);
const decode = (data64: unknown) =>
  new TextDecoder().decode(
    Uint8Array.from(atob(String(data64)), (ch) => ch.charCodeAt(0))
  );

describe('which replies are edited in place', () => {
  it('knows tqc1 comments, Q-Tube comments and SuperLikes', () => {
    expect(standardReplyKind(SUPER_LIKE)).toBe('qtube-superlike');
    expect(standardReplyKind(COMMENT)).toBe('qtube-comment');
    expect(standardReplyKind('q-blog-post-abc')).toBeNull();
  });
});

describe('rewriting a Q-Tube file', () => {
  it('changes only the comment of a SuperLike', () => {
    const raw = JSON.stringify({
      comment: 'old',
      transactionReference: 'SIG123',
      notificationInformation: { name: 'Chan' },
    });
    expect(
      JSON.parse(rewriteBlogComment('qtube-superlike', raw, 'new'))
    ).toEqual({
      comment: 'new',
      transactionReference: 'SIG123',
      notificationInformation: { name: 'Chan' },
    });
  });

  it('keeps a plain comment plain and a JSON one JSON', () => {
    expect(rewriteBlogComment('qtube-comment', 'old words', 'new')).toBe('new');
    expect(
      JSON.parse(
        rewriteBlogComment('qtube-comment', '{"text":"old","x":1}', 'new')
      )
    ).toEqual({ text: 'new', x: 1 });
  });

  it('refuses a SuperLike it cannot read', () => {
    expect(() =>
      rewriteBlogComment('qtube-superlike', 'oops', 'new')
    ).toThrow();
  });
});

describe('saving a Q-Tube SuperLike message', () => {
  it('keeps the payment and its search details', async () => {
    files[`/arbitrary/BLOG_COMMENT/Bob/${SUPER_LIKE}`] = JSON.stringify({
      comment: 'Great video',
      transactionReference: 'SIG123',
    });
    rows = [
      {
        name: 'Bob',
        identifier: SUPER_LIKE,
        metadata: {
          title: '',
          description: SIG_DESCRIPTION,
          tags: ['qtube_superlike_'],
        },
      },
    ];
    await expect(
      loadStandardReplyText({ name: 'Bob', identifier: SUPER_LIKE })
    ).resolves.toBe('Great video');

    await saveStandardReplyText({
      myName: 'Bob',
      identifier: SUPER_LIKE,
      text: 'Great video, thank you ✨',
    });

    const [call] = published();
    expect(call).toMatchObject({
      action: 'PUBLISH_QDN_RESOURCE',
      name: 'Bob',
      service: 'BLOG_COMMENT',
      identifier: SUPER_LIKE,
      description: SIG_DESCRIPTION,
      tag1: 'qtube_superlike_',
      filename: 'superlike_metadata.json',
    });
    expect(JSON.parse(decode(call.data64))).toEqual({
      comment: 'Great video, thank you ✨',
      transactionReference: 'SIG123',
    });
    await expect(loadQTubeSuperLikeMessage('Bob', SUPER_LIKE)).resolves.toBe(
      'Great video, thank you ✨'
    );
  });

  it('publishes nothing when the SuperLike is not found by search', async () => {
    files[`/arbitrary/BLOG_COMMENT/Bob/${SUPER_LIKE}`] = '{"comment":"x"}';
    await expect(
      saveStandardReplyText({
        myName: 'Bob',
        identifier: SUPER_LIKE,
        text: 'y',
      })
    ).rejects.toThrow('could not be found');
    expect(published()).toEqual([]);
  });
});

describe('saving a Q-Tube comment', () => {
  it('republishes the same identifier with the new words', async () => {
    files[`/arbitrary/BLOG_COMMENT/Bob/${COMMENT}`] = 'old words';
    rows = [
      {
        name: 'Bob',
        identifier: COMMENT,
        metadata: { description: 'FOR096:Chan_qtube_comment' },
      },
    ];
    await saveStandardReplyText({
      myName: 'Bob',
      identifier: COMMENT,
      text: '  new words  ',
    });
    const [call] = published();
    expect(call.identifier).toBe(COMMENT);
    expect(call.description).toBe('FOR096:Chan_qtube_comment');
    expect(call.filename).toBeUndefined();
    expect(decode(call.data64)).toBe('new words');
  });

  it('needs some words', async () => {
    await expect(
      saveStandardReplyText({ myName: 'Bob', identifier: COMMENT, text: ' ' })
    ).rejects.toThrow('needs some words');
    expect(published()).toEqual([]);
  });
});

describe('deleting', () => {
  const TQC1 = 'tqc1-bb4051bd0bc311fa-8fc4da4b1ae2-9h06nu4j7okg';

  it('is only for Torq Standard comments', async () => {
    expect(canDeleteStandardReply(TQC1)).toBe(true);
    expect(canDeleteStandardReply(COMMENT)).toBe(false);
    expect(canDeleteStandardReply(SUPER_LIKE)).toBe(false);
    await expect(
      deleteStandardReply({ myName: 'Bob', identifier: SUPER_LIKE, created: 1 })
    ).rejects.toThrow();
    expect(published()).toEqual([]);
  });

  it('publishes the standard one byte over a comment', async () => {
    await deleteStandardReply({ myName: 'Bob', identifier: TQC1, created: 1 });
    const [call] = published();
    expect(call).toMatchObject({
      action: 'PUBLISH_QDN_RESOURCE',
      service: 'COMMENT',
      name: 'Bob',
      identifier: TQC1,
      data64: 'RA==',
      description: '~tqc1~~x~',
    });
  });
});

describe('the Q-Tube comment limit', () => {
  it('keeps an edit to 200 characters, as Q-Tube does', async () => {
    await expect(
      saveStandardReplyText({
        myName: 'Bob',
        identifier: COMMENT,
        text: 'x'.repeat(201),
      })
    ).rejects.toThrow('200 characters');
    expect(published()).toEqual([]);
  });
});
