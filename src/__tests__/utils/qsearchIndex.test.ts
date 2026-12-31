import { describe, expect, it, vi } from 'vitest';
import { hashWordWithoutPublicSalt } from 'qapp-core';
import {
  QSEARCH_CATEGORY_PAGE,
  QSEARCH_ON_CHAIN_MAX_BYTES,
  TORQ_APP_ENTRY_DEFAULTS,
  TORQ_APP_LINK,
  buildQSearchEntry,
  hashtagEntryInput,
  indexBytes,
  isSuggestedHashtag,
  normalizeQSearchTerm,
  qsearchResources,
  rankHashtagCandidates,
  torqHashtagLink,
  torqIndexPrefix,
} from '../../utils/qsearchIndex';

// qapp-core's hashWordWithoutPublicSalt: sha256, base64 made safe, sliced.
vi.mock('qapp-core', async () => {
  const { createHash } = await import('node:crypto');
  return {
    hashWordWithoutPublicSalt: async (word: string, length: number) =>
      createHash('sha256')
        .update(word)
        .digest('base64')
        .replace(/\+/g, '.')
        .replace(/\//g, '~')
        .replace(/_/g, '!')
        .replace(/=+$/, '')
        .slice(0, length),
  };
});

const hash = (word: string) => hashWordWithoutPublicSalt(word, 20);

function decode(data64: string): unknown {
  const bytes = Uint8Array.from(atob(data64), (char) => char.charCodeAt(0));
  return JSON.parse(new TextDecoder().decode(bytes));
}

describe('Q-Search entries', () => {
  it('hashes as the index on the chain does', async () => {
    // Q-Tube's index files start idx-SgNjmFPDCKQelnw6KsLv- (its rootName).
    expect(await hash('Q-Tube')).toBe('SgNjmFPDCKQelnw6KsLv');
  });

  it('names the index file and the metadata as qapp-core does', async () => {
    const entry = await buildQSearchEntry(hashtagEntryInput('coffee'));
    const link = 'qortal://APP/Torq/hashtag/coffee';

    expect(entry.link).toBe(link);
    expect(entry.indexIdentifier).toBe(
      `idx-${await hash('Torq')}-${await hash(link)}-torq`
    );
    expect(entry.indexIdentifier.startsWith(await torqIndexPrefix())).toBe(
      true
    );
    expect(entry.indexIdentifier.length).toBeLessThanOrEqual(64);
    expect(entry.metadataIdentifier).toBe(await hash(`Torq${link}`));
    expect(entry.rows).toEqual([
      { t: 'coffee', n: 'Torq', c: QSEARCH_CATEGORY_PAGE, l: link },
    ]);
    expect(entry.metadata).toEqual({
      title: '#coffee on Torq',
      description: 'Posts tagged #coffee on Torq, newest first.',
    });
  });

  it('keeps the same identifiers, so publishing again replaces an entry', async () => {
    const first = await buildQSearchEntry(hashtagEntryInput('qortal'));
    const again = await buildQSearchEntry(hashtagEntryInput('#Qortal'));
    expect(again.indexIdentifier).toBe(first.indexIdentifier);
    expect(again.metadataIdentifier).toBe(first.metadataIdentifier);
  });

  it('reads words as Q-Search reads a query, without repeats', async () => {
    expect(normalizeQSearchTerm('  Social   Media ')).toBe('social media');
    const entry = await buildQSearchEntry({
      link: TORQ_APP_LINK,
      terms: ['Torq', 'torq ', '', 'Social  posts'],
      title: 'Torq',
      description: 'Posts',
    });
    expect(entry.rows.map((row) => row.t)).toEqual(['torq', 'social posts']);
  });

  it('puts the tag in the link path, cleaned', () => {
    expect(torqHashtagLink(' #Coffee ')).toBe(
      'qortal://APP/Torq/hashtag/coffee'
    );
  });

  it('clips titles and descriptions to what Q-Search allows', async () => {
    const entry = await buildQSearchEntry({
      link: TORQ_APP_LINK,
      terms: ['torq'],
      title: 'T'.repeat(80),
      description: 'D'.repeat(200),
    });
    expect(entry.metadata.title).toHaveLength(50);
    expect(entry.metadata.title.endsWith('…')).toBe(true);
    expect(entry.metadata.description).toHaveLength(120);
  });

  it('fits a hashtag entry and the app entry inside the transaction', async () => {
    const tag = await buildQSearchEntry(hashtagEntryInput('propagandawatch'));
    const app = await buildQSearchEntry({
      link: TORQ_APP_LINK,
      ...TORQ_APP_ENTRY_DEFAULTS,
    });
    expect(indexBytes(tag)).toBeLessThanOrEqual(QSEARCH_ON_CHAIN_MAX_BYTES);
    expect(indexBytes(app)).toBeLessThanOrEqual(QSEARCH_ON_CHAIN_MAX_BYTES);
  });

  it('publishes the index file and the metadata under the Torq name', async () => {
    const entry = await buildQSearchEntry({
      link: TORQ_APP_LINK,
      terms: ['torq'],
      title: 'Torq',
      description: 'Posts, café talk and more',
    });
    const [index, metadata] = qsearchResources(entry);

    expect(index).toMatchObject({
      name: 'Torq',
      service: 'JSON',
      identifier: entry.indexIdentifier,
    });
    expect(decode(index.data64)).toEqual(entry.rows);
    expect(metadata).toMatchObject({
      name: 'Torq',
      service: 'METADATA',
      identifier: entry.metadataIdentifier,
    });
    expect(decode(metadata.data64)).toEqual({
      title: 'Torq',
      description: 'Posts, café talk and more',
    });
  });
});

describe('hashtag candidates', () => {
  const row = (name: string, description: string, created: number) => ({
    name,
    identifier: `id-${name}-${created}`,
    created,
    metadata: { description },
  });

  it('counts posts, people and the last use, most people first', () => {
    const candidates = rankHashtagCandidates([
      row('alice', '~#coffee~,~#tea~', 100),
      row('bob', '~#coffee~', 300),
      row('carol', '~#coffee~,~@hash~', 200),
      row('alice', '~#tea~', 400),
      row('bob', '#tea is nice', 50),
      row('dave', '~#solo~', 10),
      row('dave', '~#solo~', 20),
      { identifier: 'no-name', metadata: { description: '~#coffee~' } },
      null,
    ]);

    expect(candidates).toEqual([
      { tag: 'coffee', posts: 3, people: 3, lastUsed: 300 },
      { tag: 'tea', posts: 3, people: 2, lastUsed: 400 },
    ]);
  });

  it('ticks topics that at least three people used three times', () => {
    expect(
      isSuggestedHashtag({ tag: 'a', posts: 3, people: 3, lastUsed: 0 })
    ).toBe(true);
    expect(
      isSuggestedHashtag({ tag: 'b', posts: 9, people: 2, lastUsed: 0 })
    ).toBe(false);
  });
});
