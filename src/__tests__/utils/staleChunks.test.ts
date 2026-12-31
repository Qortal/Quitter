import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  isStaleChunkError,
  reloadTorq,
  torqReloadUrl,
} from '../../utils/staleChunks';
import { UI_THEME_STORAGE_KEY } from '../../state/global/settings';

const hubWindow = window as Window & {
  __torqHubTheme?: string;
  __torqHubLang?: string;
  __torqHubIdentifier?: string | null;
};

describe('isStaleChunkError', () => {
  it('knows a part of an older Torq that is gone, in every browser', () => {
    for (const message of [
      // Chromium (Hub, GO)
      'Failed to fetch dynamically imported module: http://127.0.0.1:12391/render/APP/testing/assets/ProfileRevs-BPw7pgJ0.js',
      // Firefox
      'error loading dynamically imported module: http://localhost/assets/RevViewer-1.js',
      // Safari
      'Importing a module script failed.',
      // Vite, for the part's styles
      'Unable to preload CSS for /assets/RevEditor-2.css',
      // The node answering with a page instead of the missing file
      "'text/html' is not a valid JavaScript MIME type.",
    ]) {
      expect(isStaleChunkError(new TypeError(message))).toBe(true);
    }
  });

  it('leaves every other error alone', () => {
    expect(isStaleChunkError(new Error('post exploded'))).toBe(false);
    expect(
      isStaleChunkError(
        new TypeError("Cannot read properties of undefined (reading '0')")
      )
    ).toBe(false);
    expect(isStaleChunkError(null)).toBe(false);
    expect(
      isStaleChunkError({ message: 'Importing a module script failed.' })
    ).toBe(false);
  });
});

describe('reloading Torq', () => {
  const page = 'http://127.0.0.1:12391/render/APP/testing/u/x?q=1#h';

  afterEach(() => {
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
    delete hubWindow.__torqHubTheme;
    delete hubWindow.__torqHubLang;
    delete hubWindow.__torqHubIdentifier;
    window.sessionStorage.clear();
    window.localStorage.removeItem(UI_THEME_STORAGE_KEY);
    window.history.pushState({}, '', '/');
    document.documentElement.removeAttribute('data-theme');
    document.documentElement.style.background = '';
    document.body.style.background = '';
  });

  it("opens where Torq is, with Hub's theme, language and identifier", () => {
    window.history.pushState({}, '', '/render/APP/testing/u/x?q=1#h');
    hubWindow.__torqHubTheme = 'dark';
    hubWindow.__torqHubLang = 'de';
    hubWindow.__torqHubIdentifier = null;
    // The White look paints light even while Hub is dark.
    document.documentElement.setAttribute('data-theme', 'light');
    vi.spyOn(Date, 'now').mockReturnValue(1234);

    const url = new URL(torqReloadUrl());
    expect(url.pathname).toBe('/render/APP/testing/u/x');
    expect(url.hash).toBe('#h');
    // Hub's own format: an empty identifier when it has none.
    expect(url.search).toBe('?q=1&theme=dark&lang=de&identifier=&time=1234');
  });

  it('replaces chrome left in the URL rather than adding to it', () => {
    window.history.pushState(
      {},
      '',
      '/render/APP/testing/?theme=light&lang=en&identifier=&time=1'
    );
    hubWindow.__torqHubTheme = 'dark';
    hubWindow.__torqHubLang = 'fr';
    hubWindow.__torqHubIdentifier = 'beta';
    vi.spyOn(Date, 'now').mockReturnValue(99);

    const url = new URL(torqReloadUrl());
    expect(url.search).toBe('?theme=dark&lang=fr&identifier=beta&time=99');
  });

  it('asks GO for its bars back, keeps the colour and opens the new URL', () => {
    const replace = vi.fn();
    const reload = vi.fn();
    const qortalRequest = vi.fn(() => Promise.resolve(true));
    vi.stubGlobal('qortalRequest', qortalRequest);
    vi.stubGlobal('location', { href: page, search: '?q=1', replace, reload });
    hubWindow.__torqHubTheme = 'dark';
    hubWindow.__torqHubLang = 'en';
    vi.spyOn(Date, 'now').mockReturnValue(7);

    reloadTorq();

    expect(qortalRequest).toHaveBeenCalledWith({
      action: 'SET_FULL_SCREEN',
      enabled: false,
    });
    expect(replace).toHaveBeenCalledTimes(1);
    expect(replace).toHaveBeenCalledWith(
      'http://127.0.0.1:12391/render/APP/testing/u/x?q=1&theme=dark&lang=en&identifier=&time=7#h'
    );
    expect(qortalRequest.mock.invocationCallOrder[0]).toBeLessThan(
      replace.mock.invocationCallOrder[0]
    );
    expect(reload).not.toHaveBeenCalled();
    const background = document.createElement('div');
    background.style.background = '#0E0F14';
    expect(document.documentElement.style.background).toBe(
      background.style.background
    );
    expect(document.body.style.background).toBe(background.style.background);
  });

  it('reloads as before if the new URL cannot be opened', () => {
    const reload = vi.fn();
    const replace = vi.fn(() => {
      throw new Error('blocked');
    });
    vi.stubGlobal('location', { href: page, search: '?q=1', replace, reload });

    reloadTorq();

    expect(replace).toHaveBeenCalledTimes(1);
    expect(reload).toHaveBeenCalledTimes(1);
  });
});
