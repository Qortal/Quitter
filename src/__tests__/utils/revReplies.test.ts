import { describe, expect, it, vi } from 'vitest';

vi.mock('qapp-core', () =>
  import('../../test/qappCoreMock').then((m) => m.qappCoreModuleMock())
);

import {
  buildRevReplyResource,
  normalizeRevReply,
  type PublishRevReplyParams,
  type RevReply,
} from '../../utils/revReplies';
import { threadRevReplies } from '../../utils/revReplyThreads';
import { extractHashtagQuery } from '../../hooks/useTextFieldSuggestions';

const stored = (more: Record<string, unknown> = {}) => ({
  version: 1,
  name: 'dan',
  revName: 'ann',
  revIdentifier: 'rev-1',
  text: 'Agreed',
  createdAt: 5,
  ...more,
});

const reply = (
  identifier: string,
  createdAt: number,
  replyTo?: string
): RevReply => ({
  name: `name-${identifier}`,
  identifier,
  revName: 'ann',
  revIdentifier: 'rev-1',
  text: identifier,
  createdAt,
  ...(replyTo && {
    replyTo: { name: `name-${replyTo}`, identifier: replyTo },
  }),
});

const order = (replies: RevReply[]) =>
  threadRevReplies(replies).map(
    ({ reply: item, depth, to }) =>
      `${item.identifier}:${depth}${to ? `>${to}` : ''}`
  );

describe('Rev reply replyTo', () => {
  it('reads the reply a reply answers', () => {
    expect(
      normalizeRevReply(
        stored({ replyTo: { name: 'Simon James', identifier: 'reply-7' } }),
        'reply-9',
        'dan'
      )?.replyTo
    ).toEqual({ name: 'Simon James', identifier: 'reply-7' });
  });

  it('reads older replies, and broken or self links, as answering the Rev', () => {
    for (const replyTo of [
      undefined,
      'reply-7',
      { name: '', identifier: 'reply-7' },
      { name: 'cat', identifier: 'has spaces' },
      { name: 'cat', identifier: 'reply-9' },
    ]) {
      const read = normalizeRevReply(stored({ replyTo }), 'reply-9', 'dan');
      expect(read?.text).toBe('Agreed');
      expect(read).not.toHaveProperty('replyTo');
    }
  });

  it('publishes replyTo only when the reply answers a reply', async () => {
    const operations = {
      buildIdentifier: vi.fn(async () => 'reply-new'),
      buildSearchPrefix: vi.fn(async () => 'prefix'),
      hashString: vi.fn(async () => 'hash'),
    } as unknown as PublishRevReplyParams['identifierOperations'];
    const base = {
      userName: 'dan',
      identifierOperations: operations,
      rev: { name: 'ann', identifier: 'rev-1' },
      text: 'Agreed',
      now: 5,
    };
    const decoded = (data64: string) => JSON.parse(atob(data64));

    const plain = await buildRevReplyResource(base);
    expect(decoded(plain.resource.data64)).not.toHaveProperty('replyTo');
    expect(plain.reply).not.toHaveProperty('replyTo');

    const answer = await buildRevReplyResource({
      ...base,
      replyTo: { name: 'cat', identifier: 'reply-7' },
    });
    expect(decoded(answer.resource.data64)).toEqual(
      stored({ replyTo: { name: 'cat', identifier: 'reply-7' } })
    );
    expect(answer.reply.replyTo).toEqual({
      name: 'cat',
      identifier: 'reply-7',
    });
  });
});

describe('who a Rev reply tells', () => {
  const operations = {
    buildIdentifier: vi.fn(async () => 'reply-told'),
    buildSearchPrefix: vi.fn(async () => 'prefix'),
    hashString: vi.fn(async (value: string) => `h${value.replace(/\W/g, '')}`),
  } as unknown as PublishRevReplyParams['identifierOperations'];
  const build = (
    text: string,
    replyTo?: { name: string; identifier: string }
  ) =>
    buildRevReplyResource({
      userName: 'fay',
      identifierOperations: operations,
      rev: { name: 'gus', identifier: 'rev-told' },
      text,
      replyTo,
    }).then(({ resource }) => resource.description.split(','));

  it('marks the person answered and each person mentioned', async () => {
    expect(
      await build('Yes @hal and @{Ivy Lee}, see you', {
        name: 'jo',
        identifier: 'reply-3',
      })
    ).toEqual([
      '~rplyhgus~',
      '~rvrev-told~',
      '~rtohjo~',
      '~@hhal~',
      '~@hIvyLee~',
    ]);
  });

  it("leaves out the writer, the Rev's poster and anyone told already", async () => {
    expect(
      await build('@fay @gus @jo @Jo @hal @hal', {
        name: 'gus',
        identifier: 'reply-4',
      })
    ).toEqual(['~rplyhgus~', '~rvrev-told~', '~@hjo~', '~@hhal~']);
    expect(
      await build('Thanks @jo', { name: 'jo', identifier: 'reply-5' })
    ).toEqual(['~rplyhgus~', '~rvrev-told~', '~rtohjo~']);
  });

  it('stops at what fits in 240 bytes', async () => {
    const many = Array.from({ length: 30 }, (_, i) => `@person${i}`).join(' ');
    const description = (await build(many)).join(',');
    expect(new TextEncoder().encode(description).length).toBeLessThanOrEqual(
      240
    );
    expect(description).toContain('~@hperson0~');
    expect(description).not.toContain('~@hperson29~');
  });
});

describe('threadRevReplies', () => {
  it('lists the first reply on top', () => {
    expect(order([reply('c', 3), reply('a', 1), reply('b', 2)])).toEqual([
      'a:0',
      'b:0',
      'c:0',
    ]);
  });

  it('puts answers under the reply their conversation began with', () => {
    expect(
      order([
        reply('a', 1),
        reply('b', 2),
        reply('a1', 3, 'a'),
        reply('a1x', 4, 'a1'),
        reply('b1', 5, 'b'),
        reply('c', 6),
      ])
    ).toEqual([
      'a:0',
      'a1:1>name-a',
      'a1x:1>name-a1',
      'b:0',
      'b1:1>name-b',
      'c:0',
    ]);
  });

  it('keeps an answer whose reply is gone at the top, still naming whom it answered', () => {
    expect(order([reply('a', 1), reply('b', 2, 'gone')])).toEqual([
      'a:0',
      'b:0>name-gone',
    ]);
  });

  it('stops at a loop of answers', () => {
    expect(order([reply('a', 1, 'b'), reply('b', 2, 'a')])).toHaveLength(2);
  });
});

describe('extractHashtagQuery', () => {
  it('finds the tag being written before the caret', () => {
    expect(extractHashtagQuery('love #qor')).toBe('qor');
    expect(extractHashtagQuery('#')).toBe('');
    expect(extractHashtagQuery('a#b')).toBeNull();
    expect(extractHashtagQuery('#qortal ')).toBeNull();
  });
});
