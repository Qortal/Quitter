import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  parseRichQAppLink,
  resetRichQAppCache,
} from '../../utils/qappRichLinks';
import {
  linqsBlocks,
  linqsCoins,
  linqsTheme,
  loadLinqsPage,
  parseLinqsPage,
} from '../../utils/qappLinqs';
import { publishedThing } from '../../utils/chainPublish';

describe('Linqs links', () => {
  it('reads a page from the path, with or without @, and from ?u=', () => {
    expect(parseRichQAppLink('qortal://APP/Linqs/Mugician')).toEqual({
      kind: 'linqs-page',
      url: 'qortal://APP/Linqs/Mugician',
      name: 'Mugician',
    });
    expect(
      parseRichQAppLink('qortal://APP/linqs/@Rhythms%20of%20Health')
    ).toMatchObject({ kind: 'linqs-page', name: 'Rhythms of Health' });
    expect(parseRichQAppLink('qortal://APP/Linqs?u=crowetic')).toMatchObject({
      kind: 'linqs-page',
      name: 'crowetic',
    });
  });

  it('leaves the app itself and its files to the app card', () => {
    expect(parseRichQAppLink('qortal://APP/Linqs')).toBeNull();
    expect(parseRichQAppLink('qortal://APP/Linqs/index.html')).toBeNull();
  });

  it('shows a published page as its card in a chain card', () => {
    expect(publishedThing('JSON', 'Mugician', 'linqs_profile')).toEqual({
      kind: 'rich',
      link: {
        kind: 'linqs-page',
        url: 'qortal://APP/Linqs/Mugician',
        name: 'Mugician',
      },
    });
  });
});

describe('Linqs pages', () => {
  it('keeps only colours, styles and QDN pictures it knows', () => {
    expect(
      linqsTheme({
        bg: '#0F241B',
        bg2: 'red',
        text: '#e9f3ea',
        card: 'url(x)',
        accent: '#b6e388',
        button: 'glass',
        font: 'comic',
        bgStyle: 'image',
        bgImage: { name: 'Mugician', identifier: 'linqs_bg_ura63ytk' },
        bgDim: 200,
        cardAlpha: 10,
      })
    ).toEqual({
      bg: '#0f241b',
      bg2: '#1c2340',
      text: '#e9f3ea',
      card: '#ffffff',
      cardText: '#0c0e14',
      accent: '#b6e388',
      button: 'glass',
      font: 'sans',
      image: '/arbitrary/IMAGE/Mugician/linqs_bg_ura63ytk',
      dim: 85,
      cardAlpha: 10,
    });
    // A picture that is not a QDN image is dropped.
    expect(
      linqsTheme({
        bgStyle: 'image',
        bgImage: { name: 'x/y', identifier: 'z' },
      }).image
    ).toBeUndefined();
    expect(
      linqsTheme({
        bgStyle: 'gradient',
        bgImage: { name: 'Mugician', identifier: 'linqs_bg_a' },
      }).image
    ).toBeUndefined();
  });

  it('lists the blocks that show now, in order', () => {
    const now = 1_000_000;
    expect(
      linqsBlocks(
        [
          { type: 'header', title: 'Apps' },
          {
            type: 'link',
            title: 'Qortal World',
            url: 'qortal://APP/Qortal%20World',
            icon: '🌎',
            style: 'featured',
          },
          { type: 'link', title: 'Hidden', url: 'https://a.b', hidden: true },
          { type: 'link', title: 'Later', url: 'https://a.b', from: now + 1 },
          { type: 'link', title: 'Over', url: 'https://a.b', until: now - 1 },
          { type: 'link', title: 'No url' },
          { type: 'latest', source: 'torq', name: 'Mugician' },
          { type: 'tip', title: '' },
          { type: 'paid', title: 'Plan', price: '12.5', icon: '🏋️' },
          { type: 'goal', title: 'Studio', target: '100000' },
          { type: 'contact', text: 'Questions?' },
          { type: 'group', groupId: 694, title: 'Club' },
          { type: 'divider' },
        ],
        now
      )
    ).toEqual([
      { kind: 'header', title: 'Apps' },
      { kind: 'link', title: 'Qortal World', icon: '🌎', featured: true },
      { kind: 'tip', title: 'Support me' },
      { kind: 'paid', title: 'Plan', icon: '🏋️', price: '12.5' },
      { kind: 'goal', title: 'Studio', target: '100,000' },
      { kind: 'contact', title: 'Write to me' },
      { kind: 'group', title: 'Club' },
    ]);
  });

  it('names the coins it takes tips in', () => {
    expect(
      linqsCoins({
        coins: {
          QORT: true,
          BTC: '1J5p9UMaxTDYK96RzqNosfDqtmzsVxvTf',
          LTC: 'short',
          ARRR: 'pirate1g8383getcjpnvtuhypksx23rchylxezhskayq8z6mdy002h3xzkx45j8gy7qkez9tg4nvhd4xpj',
        },
      })
    ).toEqual(['QORT', 'BTC', 'ARRR']);
    expect(linqsCoins({ coins: { QORT: false } })).toEqual([]);
    expect(linqsCoins(undefined)).toEqual(['QORT']);
  });

  it('reads only Linqs pages', () => {
    expect(parseLinqsPage('x', { v: 1, app: 'other' })).toBeNull();
    expect(parseLinqsPage('x', { v: 2, app: 'linqs' })).toBeNull();
    expect(parseLinqsPage('x', [])).toBeNull();
    expect(
      parseLinqsPage('mugician', {
        v: 1,
        app: 'linqs',
        name: 'Mugician',
        title: '',
        bio: '  Hi!  ',
      })
    ).toMatchObject({ name: 'Mugician', title: 'Mugician', bio: 'Hi!' });
  });
});

describe('loadLinqsPage', () => {
  const fetchMock = vi.fn();

  beforeEach(() => {
    resetRichQAppCache();
    fetchMock.mockReset();
    vi.stubGlobal('fetch', fetchMock);
  });

  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('reads the JSON published under the name', async () => {
    fetchMock.mockImplementation(async (url: string) => ({
      ok: url === '/arbitrary/JSON/Rhythms%20of%20Health/linqs_profile',
      text: async () =>
        JSON.stringify({ v: 1, app: 'linqs', title: 'Rhythms', blocks: [] }),
    }));
    await expect(loadLinqsPage('Rhythms of Health')).resolves.toMatchObject({
      name: 'Rhythms of Health',
      title: 'Rhythms',
    });
  });

  it('is null for a name with no page', async () => {
    fetchMock.mockResolvedValue({
      ok: false,
      text: async () => '{"error":401}',
    });
    await expect(loadLinqsPage('nobody')).resolves.toBeNull();
  });
});
