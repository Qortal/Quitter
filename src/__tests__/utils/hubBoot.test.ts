import { afterEach, describe, expect, it } from 'vitest';
import {
  applyDocumentChrome,
  applyEmbeddedFrame,
  bootBackground,
  embeddedAppHeight,
  ensureQdnBaseHref,
  readHubFrameTheme,
  readStoredUiTheme,
  stripHubChromeSearch,
} from '../../utils/hubBoot';
import { UI_THEME_STORAGE_KEY } from '../../state/global/settings';
import { themeFromHubFrame, EnumTheme } from '../../state/global/system';

const qdnWindow = window as Window & { _qdnTheme?: string; _qdnBase?: string };

describe('hubBoot', () => {
  afterEach(() => {
    delete qdnWindow._qdnTheme;
    delete qdnWindow._qdnBase;
    window.localStorage.removeItem(UI_THEME_STORAGE_KEY);
    window.history.pushState({}, '', '/');
    document.querySelectorAll('base').forEach((node) => node.remove());
    document.documentElement.removeAttribute('data-theme');
    document.documentElement.classList.remove('torq-framed');
    document.documentElement.style.background = '';
    document.documentElement.style.colorScheme = '';
    document.documentElement.style.removeProperty('--torq-app-height');
  });

  it('reads Hub theme from the injected window value or the iframe query', () => {
    qdnWindow._qdnTheme = 'light';
    expect(readHubFrameTheme()).toBe('light');
    expect(themeFromHubFrame()).toBe(EnumTheme.LIGHT);

    delete qdnWindow._qdnTheme;
    window.history.pushState({}, '', '/render/APP/Torq/?theme=light&lang=en');
    expect(readHubFrameTheme()).toBe('light');

    window.history.pushState({}, '', '/render/APP/Torq/?theme=dark');
    expect(readHubFrameTheme()).toBe('dark');
    expect(themeFromHubFrame('dark')).toBe(EnumTheme.DARK);
  });

  it('paints the document chrome and pins asset URLs to the QDN render base', () => {
    window.localStorage.setItem(UI_THEME_STORAGE_KEY, JSON.stringify('quitter'));
    expect(readStoredUiTheme()).toBe('quitter');
    expect(bootBackground('dark', 'quitter')).toBe('#15202b');

    applyDocumentChrome('light', 'hub30');
    expect(document.documentElement.getAttribute('data-theme')).toBe('light');
    expect(document.documentElement.style.colorScheme).toBe('light');
    expect(document.documentElement.style.background.replace(/\s/g, '')).toMatch(
      /#EEE7DC|rgb\(238,231,220\)/i
    );

    qdnWindow._qdnBase = '/render/APP/Torq';
    expect(ensureQdnBaseHref()).toBe('/render/APP/Torq/');
    expect(document.querySelector('base')?.getAttribute('href')).toBe(
      '/render/APP/Torq/'
    );
  });

  it('fits the app to the iframe when GO or Hub is the parent', () => {
    expect(embeddedAppHeight(false)).toBe('100dvh');
    expect(embeddedAppHeight(true)).toBe('100%');
    expect(embeddedAppHeight(true, 812)).toBe('812px');

    applyEmbeddedFrame(window);
    expect(document.documentElement.classList.contains('torq-framed')).toBe(false);
    expect(document.documentElement.style.getPropertyValue('--torq-app-height')).toBe(
      '100dvh'
    );
  });

  it('removes Hub chrome query params but keeps app search', () => {
    window.history.pushState(
      {},
      '',
      '/search/hashtags?q=foo&theme=dark&lang=en&identifier=&time=9'
    );
    expect(stripHubChromeSearch()).toBe('/search/hashtags?q=foo');
    expect(window.location.search).toBe('?q=foo');
  });
});
