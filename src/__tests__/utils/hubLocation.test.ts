import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { Mock } from 'vitest';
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

/** The last Back list Torq sent through this parent. */
function lastHistory(parent: { postMessage: Mock }) {
  const reports = parent.postMessage.mock.calls
    .map(([data]) => data)
    .filter((data) => data.action === 'NAVIGATION_HISTORY');
  return reports[reports.length - 1]?.payload;
}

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

  it('swaps the current Hub history entry for a replace navigation', () => {
    const parent = { postMessage: vi.fn() };
    vi.spyOn(window, 'parent', 'get').mockReturnValue(
      parent as unknown as Window
    );
    const history = () => lastHistory(parent);

    notifyHubDisplayedPath('/user/alice');
    expect(history()).toEqual({
      customQDNHistoryPaths: ['/user/alice'],
      currentIndex: 0,
      isDOMContentLoaded: true,
    });

    notifyHubDisplayedPath('/user/alice/revs', { replace: true });
    expect(history()).toEqual({
      customQDNHistoryPaths: ['/user/alice/revs'],
      currentIndex: 0,
      isDOMContentLoaded: false,
    });

    notifyHubDisplayedPath('/post/alice/POST_9');
    notifyHubDisplayedPath('/post/alice/POST_9/reply/R1', { replace: true });
    expect(history()).toEqual({
      customQDNHistoryPaths: [
        '/user/alice/revs',
        '/post/alice/POST_9/reply/R1',
      ],
      currentIndex: 1,
      isDOMContentLoaded: false,
    });
  });

  it('replaces with the page before as a step back, not a second copy', () => {
    const parent = { postMessage: vi.fn() };
    vi.spyOn(window, 'parent', 'get').mockReturnValue(
      parent as unknown as Window
    );
    const history = () => lastHistory(parent);

    // Closing a Rev opened from Home.
    notifyHubDisplayedPath('/');
    notifyHubDisplayedPath('/rev/alice/REV_1');
    notifyHubDisplayedPath('/', { replace: true });
    expect(history()).toMatchObject({
      customQDNHistoryPaths: [''],
      currentIndex: 0,
    });

    // A profile tab, the same profile again from a reply, then that tab.
    notifyHubDisplayedPath('/user/alice');
    notifyHubDisplayedPath('/user/alice/replies', { replace: true });
    notifyHubDisplayedPath('/user/alice');
    notifyHubDisplayedPath('/user/alice/replies', { replace: true });
    expect(history()).toMatchObject({
      customQDNHistoryPaths: ['', '/user/alice/replies'],
      currentIndex: 1,
    });
  });

  it('follows Hub and GO Back to the entry they show', () => {
    const parent = { postMessage: vi.fn() };
    vi.spyOn(window, 'parent', 'get').mockReturnValue(
      parent as unknown as Window
    );
    const history = () => lastHistory(parent);

    // A Rev from a notification, left through its author.
    notifyHubDisplayedPath('/');
    notifyHubDisplayedPath('/notifications');
    notifyHubDisplayedPath('/rev/alice/REV_1');
    notifyHubDisplayedPath('/user/alice');
    // GO's Back to the Rev, then the Rev closes.
    markHubNavigationAsNonManual(2);
    notifyHubDisplayedPath('/rev/alice/REV_1');
    notifyHubDisplayedPath('/', { replace: true });
    expect(history()).toMatchObject({
      customQDNHistoryPaths: ['', '/notifications', ''],
      currentIndex: 2,
    });

    // The entry it names wins over a nearer one with the same path.
    notifyHubDisplayedPath('/notifications');
    notifyHubDisplayedPath('/user/alice');
    markHubNavigationAsNonManual(1);
    notifyHubDisplayedPath('/notifications');
    notifyHubDisplayedPath('/post/alice/POST_9');
    expect(history()).toMatchObject({
      customQDNHistoryPaths: ['', '/notifications', '/post/alice/POST_9'],
      currentIndex: 2,
    });
  });

  it('finds the Back entry by its path when Hub sends no usable index', () => {
    const parent = { postMessage: vi.fn() };
    vi.spyOn(window, 'parent', 'get').mockReturnValue(
      parent as unknown as Window
    );
    const history = () => lastHistory(parent);

    notifyHubDisplayedPath('/');
    notifyHubDisplayedPath('/user/alice');
    notifyHubDisplayedPath('/post/alice/POST_9');
    // GO's list is longer after a reload, so its index points elsewhere.
    markHubNavigationAsNonManual(5);
    notifyHubDisplayedPath('/user/alice');
    notifyHubDisplayedPath('/user/alice/likes', { replace: true });
    expect(history()).toMatchObject({
      customQDNHistoryPaths: ['', '/user/alice/likes'],
      currentIndex: 1,
    });

    notifyHubDisplayedPath('/post/alice/POST_9');
    markHubNavigationAsNonManual();
    notifyHubDisplayedPath('/user/alice/likes');
    notifyHubDisplayedPath('/user/alice/revs', { replace: true });
    expect(history()).toMatchObject({
      customQDNHistoryPaths: ['', '/user/alice/revs'],
      currentIndex: 1,
    });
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
