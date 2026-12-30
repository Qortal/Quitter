import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  loadAppPage,
  plainPageText,
  readAppPage,
  readAppShots,
} from '../../utils/hubAppPage';
import { resetQAppDataCache } from '../../utils/qappData';
import {
  findQortalAppOrWebsiteLinks,
  openableQortalLink,
  parseAppPageLink,
  parseQortalAppOrWebsiteLink,
} from '../../utils/qortalAppLinks';

vi.mock('qapp-core', () => ({}));

beforeEach(() => resetQAppDataCache());
afterEach(() => vi.unstubAllGlobals());

describe('links to an app page', () => {
  it('reads apps, websites and widgets', () => {
    expect(parseAppPageLink('qortal://use-app-page/APP/Alice%20App')).toEqual({
      url: 'qortal://use-app-page/APP/Alice%20App',
      name: 'Alice App',
      service: 'APP',
      identifier: '',
      openUrl: 'qortal://APP/Alice%20App',
    });
    expect(
      parseAppPageLink('qortal://use-app-page/website/Alice+App/')
    ).toMatchObject({ name: 'Alice App', service: 'WEBSITE' });
    expect(
      parseAppPageLink('qortal://use-app-page/APP/alice?identifier=go-widget-a')
    ).toMatchObject({
      identifier: 'go-widget-a',
      openUrl: 'qortal://APP/alice/go-widget-a',
    });
    expect(
      parseAppPageLink('qortal://use-app-page/APP/alice?identifier=default')
    ).toMatchObject({ identifier: '', openUrl: 'qortal://APP/alice' });
  });

  it('leaves other links alone', () => {
    expect(parseAppPageLink('qortal://APP/alice')).toBeNull();
    expect(parseAppPageLink('qortal://use-app-page/VIDEO/alice')).toBeNull();
    expect(parseAppPageLink('qortal://use-app-page/APP/a/b')).toBeNull();
    expect(parseAppPageLink('qortal://use-group/action-join')).toBeNull();
  });

  it('are found in a post and kept as written', () => {
    const url = 'qortal://use-app-page/APP/QCV';
    expect(findQortalAppOrWebsiteLinks(`See ${url}.`)).toEqual([
      { url, name: 'QCV', service: 'APP' },
    ]);
    expect(parseQortalAppOrWebsiteLink(url)?.url).toBe(url);
    expect(openableQortalLink(url)).toBe(url);
  });
});

describe('the page', () => {
  it('shows simple Markdown as plain text', () => {
    expect(
      plainPageText('## New\r\n\n- **One** thing\n* Two\n\n\n\nEnd', 100)
    ).toBe('New\n\n• One thing\n• Two\n\nEnd');
  });

  it('keeps only links a card can follow', () => {
    expect(
      readAppPage({
        v: 1,
        about: 'Hi',
        version: '1.2',
        links: {
          website: 'https://example.org',
          source: 'javascript:alert(1)',
          support: 'qortal://APP/Q-Mail/to/alice',
        },
      })
    ).toEqual({
      about: 'Hi',
      whatsNew: '',
      version: '1.2',
      links: [
        { kind: 'website', url: 'https://example.org/' },
        { kind: 'support', url: 'qortal://APP/Q-Mail/to/alice' },
      ],
    });
    expect(
      readAppPage({ v: 1, whatsNew: "## What's new in 1.2\n\n- Seeds" })
    ).toMatchObject({ whatsNew: '• Seeds' });
    expect(readAppPage({ v: 2 })).toBeNull();
    expect(readAppPage(null)).toBeNull();
  });

  it('takes at most five screenshots, none twice or from elsewhere', () => {
    const shots = readAppShots(
      {
        v: 1,
        shots: [
          { file: '1.webp', caption: 'Start', width: 1600, height: 1000 },
          { file: '1.webp' },
          { file: '../index.html' },
          null,
          ...[2, 3, 4, 5, 6].map((n) => ({ file: `${n}.png` })),
        ],
      },
      (file) => `/${file}`
    );
    expect(shots.map((shot) => shot.url)).toEqual([
      '/1.webp',
      '/2.png',
      '/3.png',
      '/4.png',
      '/5.png',
    ]);
    expect(shots[0]).toMatchObject({ caption: 'Start', ratio: 1.6 });
    expect(shots[1].ratio).toBe(0);
  });

  it('is empty for an app without one, and asks for nothing more', async () => {
    const fetchMock = vi.fn(async () => ({ ok: true, json: async () => [] }));
    vi.stubGlobal('fetch', fetchMock);
    expect(await loadAppPage('APP', 'alice')).toMatchObject({
      about: '',
      shots: [],
      links: [],
    });
    expect(fetchMock).toHaveBeenCalledTimes(2);
  });
});
