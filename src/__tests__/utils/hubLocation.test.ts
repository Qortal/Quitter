import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  buildPublishedPostLink,
  buildSharedPostLink,
  currentQortalAppName,
  hubDisplayPath,
  markHubNavigationAsNonManual,
  normalizeHubPath,
  notifyHubDisplayedPath,
  resetHubLocationHistory,
  resolveQdnBase,
  toAppPath,
} from '../../utils/hubLocation';
import { hubRefreshRenderUrl, stripHubChromeSearch } from '../../utils/hubBoot';

const qdnWindow = window as Window & {
  _qdnBase?: string;
  _qdnName?: string;
  _qdnService?: string;
};

describe('hubLocation', () => {
  beforeEach(() => {
    resetHubLocationHistory();
    delete qdnWindow._qdnBase;
    delete qdnWindow._qdnName;
    delete qdnWindow._qdnService;
  });

  afterEach(() => {
    resetHubLocationHistory();
    window.history.pushState({}, '', '/');
    vi.restoreAllMocks();
  });

  it('prefers the injected QDN base and strips a trailing slash', () => {
    qdnWindow._qdnBase = '/render/APP/Torq/';
    expect(resolveQdnBase()).toBe('/render/APP/Torq');
  });

  it('derives a render base from the current URL when Hub did not inject one', () => {
    window.history.pushState({}, '', '/render/APP/Torq/post/alice/POST_9');
    expect(resolveQdnBase()).toBe('/render/APP/Torq');
    expect(
      normalizeHubPath('/render/APP/Torq/post/alice/POST_9')
    ).toBe('/post/alice/POST_9');
    expect(toAppPath('/render/APP/Torq/post/alice/POST_9')).toBe(
      '/post/alice/POST_9'
    );
  });

  it('builds a share link for the running Q-App name', () => {
    qdnWindow._qdnName = 'Torq';
    expect(currentQortalAppName()).toBe('Torq');
    expect(buildPublishedPostLink('alice', 'POST_9')).toBe(
      'qortal://APP/Torq/post/alice/POST_9'
    );
    expect(
      buildSharedPostLink('bob', 'REPLY_B', {
        name: 'alice',
        identifier: 'POST_9',
      })
    ).toBe('qortal://APP/Torq/post/alice/POST_9/reply/REPLY_B');
  });

  it('tells Hub/GO the displayed post path so the address bar can update', () => {
    const parent = { postMessage: vi.fn() };
    vi.spyOn(window, 'parent', 'get').mockReturnValue(
      parent as unknown as Window
    );
    qdnWindow._qdnName = 'Torq';
    qdnWindow._qdnService = 'APP';

    notifyHubDisplayedPath('/post/alice/POST_9');

    expect(parent.postMessage).toHaveBeenCalledWith(
      {
        requestedHandler: 'UI',
        action: 'QDN_RESOURCE_DISPLAYED',
        service: 'APP',
        name: 'Torq',
        path: '/post/alice/POST_9',
      },
      '*'
    );
    expect(parent.postMessage).toHaveBeenCalledWith(
      expect.objectContaining({
        action: 'NAVIGATION_HISTORY',
        payload: expect.objectContaining({
          customQDNHistoryPaths: ['/post/alice/POST_9'],
          currentIndex: 0,
        }),
      }),
      '*'
    );
  });

  it('strips Hub iframe chrome query params so refresh can reload the app', () => {
    expect(
      normalizeHubPath('/?theme=dark&lang=en&identifier=&time=12')
    ).toBe('/');
    expect(hubDisplayPath('/?theme=dark&lang=en&identifier=&time=12')).toBe('');
    expect(
      normalizeHubPath('/search/hashtags?q=foo&theme=dark')
    ).toBe('/search/hashtags');
    expect(
      normalizeHubPath('/render/APP/Torq/?theme=light&lang=en&identifier=')
    ).toBe('/');
    expect(
      toAppPath('/render/APP/Torq/post/alice/POST_9?theme=dark&time=9')
    ).toBe('/post/alice/POST_9');

    expect(
      hubRefreshRenderUrl(
        'APP',
        'Torq',
        normalizeHubPath('/?theme=dark&lang=en&identifier=&time=12')
      )
    ).toBe('/render/APP/Torq/?theme=dark&lang=en&identifier=&time=1');
    expect(
      hubRefreshRenderUrl(
        'APP',
        'Torq',
        '/?theme=dark&lang=en&identifier='
      )
    ).toContain('identifier=?theme=dark');

    const parent = { postMessage: vi.fn() };
    vi.spyOn(window, 'parent', 'get').mockReturnValue(
      parent as unknown as Window
    );
    notifyHubDisplayedPath('/?theme=dark&lang=en&identifier=&time=12');
    expect(parent.postMessage).toHaveBeenCalledWith(
      expect.objectContaining({
        action: 'QDN_RESOURCE_DISPLAYED',
        path: '',
      }),
      '*'
    );
    expect(parent.postMessage.mock.calls[0][0]).not.toHaveProperty('identifier');
  });

  it('strips Hub chrome query params from the iframe URL', () => {
    window.history.pushState(
      {},
      '',
      '/render/APP/Torq/?theme=dark&lang=en&identifier=&time=12'
    );
    expect(stripHubChromeSearch()).toBe('/render/APP/Torq/');
    expect(window.location.search).toBe('');
  });

  it('does not add a Hub history entry for back/forward navigation', () => {
    const parent = { postMessage: vi.fn() };
    vi.spyOn(window, 'parent', 'get').mockReturnValue(
      parent as unknown as Window
    );

    notifyHubDisplayedPath('/');
    notifyHubDisplayedPath('/post/alice/POST_9');
    parent.postMessage.mockClear();
    markHubNavigationAsNonManual();
    notifyHubDisplayedPath('/');

    expect(parent.postMessage).toHaveBeenCalledWith(
      expect.objectContaining({
        action: 'QDN_RESOURCE_DISPLAYED',
        path: '',
      }),
      '*'
    );
    expect(parent.postMessage).not.toHaveBeenCalledWith(
      expect.objectContaining({ action: 'NAVIGATION_HISTORY' }),
      '*'
    );
  });
});
