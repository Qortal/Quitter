import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, renderHook } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { Provider, createStore } from 'jotai';
import type { ReactNode } from 'react';

const changeLanguage = vi.hoisted(() => vi.fn());

vi.mock('react-i18next', async (importOriginal) => {
  const actual = await importOriginal<typeof import('react-i18next')>();
  return {
    ...actual,
    useTranslation: () => ({ i18n: { changeLanguage } }),
  };
});

vi.mock('../../i18n/i18n', () => ({
  supportedLanguages: ['en', 'de'],
}));

import { useIframe } from '../../hooks/useIframeListener';
import { EnumTheme, themeAtom } from '../../state/global/system';
import { readHubFrameTheme, readHubLang } from '../../utils/hubBoot';
import { resetHubLocationHistory } from '../../utils/hubLocation';

const hubWindow = window as Window & {
  _qdnLang?: string;
  __torqHubTheme?: string;
  __torqHubLang?: string;
};

function post(data: Record<string, unknown>) {
  act(() => {
    window.dispatchEvent(new MessageEvent('message', { data }));
  });
}

describe("useIframe and Hub's theme and language", () => {
  let store: ReturnType<typeof createStore>;

  function wrapper({ children }: { children: ReactNode }) {
    return (
      <Provider store={store}>
        <MemoryRouter initialEntries={['/']}>{children}</MemoryRouter>
      </Provider>
    );
  }

  beforeEach(() => {
    store = createStore();
    changeLanguage.mockClear();
    resetHubLocationHistory();
    vi.spyOn(window, 'parent', 'get').mockReturnValue({
      postMessage: vi.fn(),
    } as unknown as Window);
  });

  afterEach(() => {
    resetHubLocationHistory();
    vi.restoreAllMocks();
    // qapp-core types _qdnTheme as always there.
    Reflect.deleteProperty(window, '_qdnTheme');
    delete hubWindow._qdnLang;
    delete hubWindow.__torqHubTheme;
    delete hubWindow.__torqHubLang;
    window.sessionStorage.clear();
    window.localStorage.removeItem('torq-hub-theme-last');
    window.localStorage.removeItem('torq-hub-lang-last');
  });

  it("opens in Hub's remembered language, not the node's default", () => {
    // Reloaded without ?lang=: the node says English, Hub shows German.
    hubWindow._qdnLang = 'en';
    hubWindow.__torqHubLang = 'de';

    renderHook(() => useIframe(), { wrapper });

    expect(changeLanguage).toHaveBeenCalledWith('de');
    expect(changeLanguage).not.toHaveBeenCalledWith('en');
  });

  it("remembers Hub's theme and language changes for the next reload", () => {
    hubWindow.__torqHubTheme = 'dark';
    hubWindow.__torqHubLang = 'en';
    renderHook(() => useIframe(), { wrapper });
    expect(store.get(themeAtom)).toBe(EnumTheme.DARK);

    post({ action: 'THEME_CHANGED', theme: 'light' });
    expect(store.get(themeAtom)).toBe(EnumTheme.LIGHT);
    expect(readHubFrameTheme()).toBe('light');
    expect(hubWindow._qdnTheme).toBe('light');
    expect(window.sessionStorage.getItem('torq-hub-theme')).toBe('light');
    // And for a tab that lost its own, on this device.
    expect(window.localStorage.getItem('torq-hub-theme-last')).toBe('light');

    post({ action: 'LANGUAGE_CHANGED', language: 'de' });
    expect(changeLanguage).toHaveBeenLastCalledWith('de');
    expect(readHubLang()).toBe('de');
    expect(window.sessionStorage.getItem('torq-hub-lang')).toBe('de');
    expect(window.localStorage.getItem('torq-hub-lang-last')).toBe('de');

    // Torq has no Japanese, but a reload still asks for what Hub shows.
    post({ action: 'LANGUAGE_CHANGED', language: 'ja' });
    expect(changeLanguage).not.toHaveBeenCalledWith('ja');
    expect(readHubLang()).toBe('ja');

    // Anything but dark or light is ignored.
    post({ action: 'THEME_CHANGED', theme: 'sepia' });
    expect(readHubFrameTheme()).toBe('light');
    expect(window.localStorage.getItem('torq-hub-theme-last')).toBe('light');
  });
});
