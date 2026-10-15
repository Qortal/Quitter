import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import {
  applyDocumentChrome,
  applyEmbeddedFrame,
  bootBackground,
  embeddedAppHeight,
  ensureQdnBaseHref,
  paintedMode,
  readHubFrameTheme,
  readHubIdentifier,
  readHubLang,
  readStoredColorMode,
  readStoredUiTheme,
  rememberHubFrameTheme,
  rememberHubLang,
  stripHubChromeSearch,
} from '../../utils/hubBoot';
import {
  COLOR_MODE_STORAGE_KEY,
  UI_THEME_STORAGE_KEY,
} from '../../state/global/settings';
import { themeFromHubFrame, EnumTheme } from '../../state/global/system';

const qdnWindow = window as Window & {
  _qdnTheme?: string;
  _qdnLang?: string;
  _qdnBase?: string;
  __torqHubTheme?: string;
  __torqHubLang?: string;
  __torqHubIdentifier?: string | null;
};

/** The inline script in index.html that paints the page before React mounts. */
const indexBootScript = (() => {
  const html = readFileSync(resolve('index.html'), 'utf8');
  const inline = html.match(/<script>([\s\S]*?)<\/script>/);
  if (!inline) throw new Error('index.html boot script not found');
  return inline[1];
})();

function runIndexBootScript() {
  new Function(indexBootScript)();
}

/** Let jsdom normalise the colour the same way it did for the page. */
function cssBackground(color: string): string {
  const probe = document.createElement('div');
  probe.style.background = color;
  return probe.style.background;
}

describe('hubBoot', () => {
  afterEach(() => {
    delete qdnWindow._qdnTheme;
    delete qdnWindow._qdnLang;
    delete qdnWindow._qdnBase;
    delete qdnWindow.__torqHubTheme;
    delete qdnWindow.__torqHubLang;
    delete qdnWindow.__torqHubIdentifier;
    window.sessionStorage.clear();
    window.localStorage.removeItem('torq-hub-theme-last');
    window.localStorage.removeItem('torq-hub-lang-last');
    window.localStorage.removeItem(UI_THEME_STORAGE_KEY);
    window.localStorage.removeItem(COLOR_MODE_STORAGE_KEY);
    window.history.pushState({}, '', '/');
    document.querySelectorAll('base').forEach((node) => node.remove());
    document.documentElement.removeAttribute('data-theme');
    document.documentElement.removeAttribute('data-ui-theme');
    document.documentElement.classList.remove('torq-framed');
    document.documentElement.style.background = '';
    document.documentElement.style.colorScheme = '';
    document.documentElement.style.minHeight = '';
    document.documentElement.style.height = '';
    document.body.style.background = '';
    document.documentElement.style.removeProperty('--torq-app-height');
  });

  it('reads Hub theme from the iframe query, else what this tab remembered', () => {
    window.history.pushState({}, '', '/render/APP/Torq/?theme=light&lang=en');
    expect(readHubFrameTheme()).toBe('light');
    expect(themeFromHubFrame()).toBe(EnumTheme.LIGHT);

    window.history.pushState({}, '', '/render/APP/Torq/?theme=dark');
    expect(readHubFrameTheme()).toBe('dark');
    expect(themeFromHubFrame('dark')).toBe(EnumTheme.DARK);

    window.history.pushState({}, '', '/render/APP/Torq/u/alice');
    window.sessionStorage.setItem('torq-hub-theme', 'light');
    expect(readHubFrameTheme()).toBe('light');

    // What the boot script kept from Hub's URL wins over everything else.
    qdnWindow.__torqHubTheme = 'dark';
    expect(readHubFrameTheme()).toBe('dark');
  });

  it("ignores the node's light default when Hub's theme is missing from the URL", () => {
    // The node renders a URL without ?theme= with _qdnTheme "light".
    qdnWindow._qdnTheme = 'light';
    window.history.pushState({}, '', '/render/APP/Torq/u/alice');
    expect(readHubFrameTheme()).toBe('dark');
  });

  it('falls back to the theme Hub last gave Torq on this device, after the URL and this tab', () => {
    // GO recreated its WebView, or a new tab opened on a deep address: no
    // ?theme= and nothing kept for this tab. The node says light.
    qdnWindow._qdnTheme = 'light';
    window.history.pushState({}, '', '/render/APP/Torq/settings');
    window.localStorage.setItem('torq-hub-theme-last', 'light');
    expect(readHubFrameTheme()).toBe('light');
    window.localStorage.setItem('torq-hub-theme-last', 'dark');
    expect(readHubFrameTheme()).toBe('dark');

    // This tab's own memory beats the device's.
    window.sessionStorage.setItem('torq-hub-theme', 'light');
    expect(readHubFrameTheme()).toBe('light');

    // And the URL beats both.
    window.history.pushState({}, '', '/render/APP/Torq/settings?theme=dark');
    expect(readHubFrameTheme()).toBe('dark');

    // Anything but dark or light is not a theme.
    window.history.pushState({}, '', '/render/APP/Torq/settings');
    window.sessionStorage.clear();
    window.localStorage.setItem('torq-hub-theme-last', 'sepia');
    expect(readHubFrameTheme()).toBe('dark');
  });

  it('reads Hub language and identifier the same way', () => {
    qdnWindow._qdnLang = 'en';
    expect(readHubLang()).toBe('en');
    window.sessionStorage.setItem('torq-hub-lang', 'ru');
    expect(readHubLang()).toBe('ru');
    window.history.pushState({}, '', '/render/APP/Torq/?lang=fr');
    expect(readHubLang()).toBe('fr');
    qdnWindow.__torqHubLang = 'de';
    expect(readHubLang()).toBe('de');

    // What Hub last gave Torq on this device comes after this tab's.
    delete qdnWindow.__torqHubLang;
    window.history.pushState({}, '', '/render/APP/Torq/');
    window.localStorage.setItem('torq-hub-lang-last', 'it');
    expect(readHubLang()).toBe('ru');
    window.sessionStorage.clear();
    expect(readHubLang()).toBe('it');
    // It goes into URLs as is.
    window.localStorage.setItem('torq-hub-lang-last', 'it&identifier=x');
    expect(readHubLang()).toBe('en');

    expect(readHubIdentifier()).toBe('');
    qdnWindow.__torqHubIdentifier = null;
    expect(readHubIdentifier()).toBe('');
    qdnWindow.__torqHubIdentifier = 'beta';
    expect(readHubIdentifier()).toBe('beta');
  });

  it("remembers Hub's later theme and language changes for a reload", () => {
    qdnWindow.__torqHubTheme = 'dark';
    rememberHubFrameTheme('light');
    expect(readHubFrameTheme()).toBe('light');
    expect(qdnWindow._qdnTheme).toBe('light');
    expect(window.sessionStorage.getItem('torq-hub-theme')).toBe('light');
    expect(window.localStorage.getItem('torq-hub-theme-last')).toBe('light');

    rememberHubLang('de');
    expect(readHubLang()).toBe('de');
    expect(qdnWindow._qdnLang).toBe('de');
    expect(window.sessionStorage.getItem('torq-hub-lang')).toBe('de');
    expect(window.localStorage.getItem('torq-hub-lang-last')).toBe('de');

    // It goes into URLs as is.
    rememberHubLang('de&identifier=x');
    expect(readHubLang()).toBe('de');
    expect(window.localStorage.getItem('torq-hub-lang-last')).toBe('de');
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

  it('paints every UI theme in index.html the same as bootBackground()', () => {
    const uiThemes = ['hub30', 'quitter', 'x', 'white'] as const;
    const modes = ['dark', 'light'] as const;
    const expected = {
      hub30: { dark: '#0E0F14', light: '#EEE7DC' },
      quitter: { dark: '#15202b', light: '#f7f9fc' },
      x: { dark: '#000000', light: '#ffffff' },
      white: { dark: '#ffffff', light: '#ffffff' },
    };

    for (const ui of uiThemes) {
      for (const mode of modes) {
        window.localStorage.setItem(UI_THEME_STORAGE_KEY, JSON.stringify(ui));
        window.history.pushState({}, '', `/render/APP/Torq/?theme=${mode}`);
        runIndexBootScript();

        const root = document.documentElement;
        const paintedMode = ui === 'white' ? 'light' : mode;
        const label = `${ui} / ${mode}`;
        expect(bootBackground(mode, ui), label).toBe(expected[ui][mode]);
        expect(root.getAttribute('data-ui-theme'), label).toBe(ui);
        expect(root.getAttribute('data-theme'), label).toBe(paintedMode);
        expect(root.style.colorScheme, label).toBe(paintedMode);
        expect(root.style.background, label).toBe(
          cssBackground(bootBackground(mode, ui))
        );
        expect(document.body.style.background, label).toBe(
          cssBackground(bootBackground(mode, ui))
        );
      }
    }
  });

  it('paints light or dark as picked in Settings, else as Hub shows it', () => {
    expect(readStoredColorMode()).toBe('hub');
    expect(paintedMode('light', 'hub30', 'hub')).toBe('light');
    expect(paintedMode('light', 'hub30', 'dark')).toBe('dark');
    expect(paintedMode('dark', 'quitter', 'light')).toBe('light');
    // White has no dark version.
    expect(paintedMode('dark', 'white', 'dark')).toBe('light');

    window.localStorage.setItem(COLOR_MODE_STORAGE_KEY, JSON.stringify('dark'));
    expect(readStoredColorMode()).toBe('dark');
    // A reload paints the frame in the colour picked, not Hub's.
    expect(bootBackground('light', 'hub30')).toBe('#0E0F14');
    expect(bootBackground('light', 'hub30', 'hub')).toBe('#EEE7DC');

    qdnWindow.__torqHubTheme = 'light';
    window.localStorage.setItem(UI_THEME_STORAGE_KEY, JSON.stringify('x'));
    applyDocumentChrome();
    const root = document.documentElement;
    expect(root.getAttribute('data-theme')).toBe('dark');
    expect(root.style.background).toBe(cssBackground('#000000'));

    window.localStorage.setItem(COLOR_MODE_STORAGE_KEY, JSON.stringify('dim'));
    expect(readStoredColorMode()).toBe('hub');
    window.localStorage.setItem(COLOR_MODE_STORAGE_KEY, '{not json');
    expect(readStoredColorMode()).toBe('hub');
  });

  it('paints the light or dark picked in Settings in index.html, as bootBackground() does', () => {
    const uiThemes = ['hub30', 'quitter', 'x', 'white'] as const;
    const hubModes = ['dark', 'light'] as const;
    const choices = ['hub', 'dark', 'light'] as const;

    for (const ui of uiThemes) {
      for (const hubMode of hubModes) {
        for (const choice of choices) {
          window.sessionStorage.clear();
          window.localStorage.setItem(UI_THEME_STORAGE_KEY, JSON.stringify(ui));
          window.localStorage.setItem(
            COLOR_MODE_STORAGE_KEY,
            JSON.stringify(choice)
          );
          window.history.pushState(
            {},
            '',
            `/render/APP/Torq/?theme=${hubMode}`
          );
          runIndexBootScript();

          const root = document.documentElement;
          const painted = paintedMode(hubMode, ui, choice);
          const label = `${ui} / ${hubMode} / ${choice}`;
          expect(root.getAttribute('data-theme'), label).toBe(painted);
          expect(root.style.colorScheme, label).toBe(painted);
          expect(root.style.background, label).toBe(
            cssBackground(bootBackground(hubMode, ui))
          );
          // What Hub shows is still kept for the next reload.
          expect(qdnWindow.__torqHubTheme, label).toBe(hubMode);
          expect(window.sessionStorage.getItem('torq-hub-theme'), label).toBe(
            hubMode
          );
        }
      }
    }
  });

  it('follows Hub in index.html when the light or dark choice is unreadable', () => {
    window.localStorage.setItem(COLOR_MODE_STORAGE_KEY, '{not json');
    window.history.pushState({}, '', '/render/APP/Torq/?theme=light');
    runIndexBootScript();
    expect(document.documentElement.getAttribute('data-theme')).toBe('light');

    window.localStorage.setItem(COLOR_MODE_STORAGE_KEY, JSON.stringify('dim'));
    window.history.pushState({}, '', '/render/APP/Torq/?theme=dark');
    runIndexBootScript();
    expect(document.documentElement.getAttribute('data-theme')).toBe('dark');
  });

  it('falls back to Hub 3.0 in index.html for a missing or unknown UI theme', () => {
    window.history.pushState({}, '', '/render/APP/Torq/?theme=light');
    runIndexBootScript();
    expect(document.documentElement.getAttribute('data-ui-theme')).toBe('hub30');
    expect(document.documentElement.style.background).toBe(cssBackground('#EEE7DC'));

    window.localStorage.setItem(UI_THEME_STORAGE_KEY, JSON.stringify('neon'));
    window.history.pushState({}, '', '/render/APP/Torq/?theme=dark');
    runIndexBootScript();
    expect(document.documentElement.getAttribute('data-ui-theme')).toBe('hub30');
    expect(document.documentElement.style.background).toBe(cssBackground('#0E0F14'));
  });

  it("keeps Hub's theme and language in index.html when a reload drops them", () => {
    // Hub opens Torq in light, in German.
    window.history.pushState(
      {},
      '',
      '/render/APP/Torq/?theme=light&lang=de&identifier=&time=5'
    );
    runIndexBootScript();
    expect(document.documentElement.getAttribute('data-theme')).toBe('light');
    expect(qdnWindow.__torqHubTheme).toBe('light');
    expect(qdnWindow._qdnTheme).toBe('light');
    expect(qdnWindow.__torqHubLang).toBe('de');
    expect(qdnWindow._qdnLang).toBe('de');
    expect(qdnWindow.__torqHubIdentifier).toBe('');
    expect(window.location.search).toBe('');

    // Hub turns dark, then Torq loads again from its tidied URL: the node
    // injects its defaults, light and English.
    rememberHubFrameTheme('dark');
    qdnWindow._qdnTheme = 'light';
    qdnWindow._qdnLang = 'en';
    window.history.pushState({}, '', '/render/APP/Torq/u/alice');
    runIndexBootScript();
    const root = document.documentElement;
    expect(root.getAttribute('data-theme')).toBe('dark');
    expect(root.style.background).toBe(cssBackground('#0E0F14'));
    expect(qdnWindow._qdnTheme).toBe('dark');
    expect(qdnWindow._qdnLang).toBe('de');
    expect(qdnWindow.__torqHubIdentifier).toBeNull();
  });

  it('opens dark in index.html when neither the URL, this tab nor this device knows the theme', () => {
    qdnWindow._qdnTheme = 'light';
    window.history.pushState({}, '', '/render/APP/Torq/');
    runIndexBootScript();
    expect(document.documentElement.getAttribute('data-theme')).toBe('dark');
    expect(qdnWindow.__torqHubLang).toBe('en');
    expect(window.sessionStorage.getItem('torq-hub-theme')).toBe('dark');
    // A guess is not something Hub said.
    expect(window.localStorage.getItem('torq-hub-theme-last')).toBeNull();
    expect(window.localStorage.getItem('torq-hub-lang-last')).toBeNull();
  });

  it("opens in index.html in the theme Hub last gave Torq on this device when the tab's is gone", () => {
    // Hub opens Torq in light, in Italian, on this device.
    window.history.pushState({}, '', '/render/APP/Torq/?theme=light&lang=it');
    runIndexBootScript();
    expect(window.localStorage.getItem('torq-hub-theme-last')).toBe('light');
    expect(window.localStorage.getItem('torq-hub-lang-last')).toBe('it');

    // GO's WebView is recreated on a deep address: no ?theme=, no tab
    // memory, and the node says light and English.
    window.sessionStorage.clear();
    delete qdnWindow.__torqHubTheme;
    delete qdnWindow.__torqHubLang;
    qdnWindow._qdnTheme = 'light';
    qdnWindow._qdnLang = 'en';
    window.localStorage.setItem('torq-hub-theme-last', 'dark');
    window.history.pushState({}, '', '/render/APP/Torq/settings');
    runIndexBootScript();
    const root = document.documentElement;
    expect(root.getAttribute('data-theme')).toBe('dark');
    expect(root.style.background).toBe(cssBackground('#0E0F14'));
    expect(qdnWindow._qdnTheme).toBe('dark');
    expect(qdnWindow._qdnLang).toBe('it');
    // This tab keeps it from now on.
    expect(window.sessionStorage.getItem('torq-hub-theme')).toBe('dark');
    expect(window.sessionStorage.getItem('torq-hub-lang')).toBe('it');
  });

  it("puts the URL first in index.html, then this tab's memory, then the device's", () => {
    window.localStorage.setItem('torq-hub-theme-last', 'light');
    window.localStorage.setItem('torq-hub-lang-last', 'it');
    window.sessionStorage.setItem('torq-hub-theme', 'dark');
    window.sessionStorage.setItem('torq-hub-lang', 'fr');
    qdnWindow._qdnTheme = 'light';
    window.history.pushState({}, '', '/render/APP/Torq/settings');
    runIndexBootScript();
    expect(document.documentElement.getAttribute('data-theme')).toBe('dark');
    expect(qdnWindow.__torqHubLang).toBe('fr');
    // Only what Hub said goes to the device's memory.
    expect(window.localStorage.getItem('torq-hub-theme-last')).toBe('light');
    expect(window.localStorage.getItem('torq-hub-lang-last')).toBe('it');

    window.history.pushState(
      {},
      '',
      '/render/APP/Torq/settings?theme=light&lang=de'
    );
    runIndexBootScript();
    expect(document.documentElement.getAttribute('data-theme')).toBe('light');
    expect(qdnWindow.__torqHubLang).toBe('de');
    expect(window.localStorage.getItem('torq-hub-theme-last')).toBe('light');
    expect(window.localStorage.getItem('torq-hub-lang-last')).toBe('de');
  });

  it("keeps Hub's own theme on this device in index.html, not the one picked in Settings", () => {
    window.localStorage.setItem(UI_THEME_STORAGE_KEY, JSON.stringify('white'));
    window.history.pushState({}, '', '/render/APP/Torq/?theme=dark');
    runIndexBootScript();
    expect(document.documentElement.getAttribute('data-theme')).toBe('light');
    expect(window.localStorage.getItem('torq-hub-theme-last')).toBe('dark');

    window.localStorage.setItem(UI_THEME_STORAGE_KEY, JSON.stringify('x'));
    window.localStorage.setItem(COLOR_MODE_STORAGE_KEY, JSON.stringify('dark'));
    window.history.pushState({}, '', '/render/APP/Torq/?theme=light');
    runIndexBootScript();
    expect(document.documentElement.getAttribute('data-theme')).toBe('dark');
    expect(window.localStorage.getItem('torq-hub-theme-last')).toBe('light');
  });

  it("ignores in index.html a device theme or language that isn't one", () => {
    window.localStorage.setItem('torq-hub-theme-last', 'sepia');
    window.localStorage.setItem('torq-hub-lang-last', 'de"><script>');
    window.history.pushState({}, '', '/render/APP/Torq/');
    runIndexBootScript();
    expect(document.documentElement.getAttribute('data-theme')).toBe('dark');
    expect(qdnWindow.__torqHubLang).toBe('en');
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
