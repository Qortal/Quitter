import {
  UI_THEME_HUB,
  UI_THEME_QUITTER,
  UI_THEME_WHITE,
  UI_THEME_X,
  isUiThemeId,
  type TorqUiThemeId,
} from '../styles/theme/theme';
import {
  COLOR_MODE_STORAGE_KEY,
  normalizeColorMode,
  type ColorModeChoice,
} from '../state/global/settings';
import { resolveQdnBase } from './hubLocation';

const UI_THEME_STORAGE_KEY = 'torq-ui-theme-v2';
// Hub's theme and language for this tab, kept by the boot script in
// index.html and by the listener for Hub's changes.
const HUB_THEME_STORAGE_KEY = 'torq-hub-theme';
const HUB_LANG_STORAGE_KEY = 'torq-hub-lang';
// The last theme and language Hub gave Torq on this device, for a tab that
// lost its own (GO's WebView recreated, a new tab opened on a deep address).
// Every Q-App from one node shares this storage, hence the prefix.
const HUB_THEME_LAST_KEY = 'torq-hub-theme-last';
const HUB_LANG_LAST_KEY = 'torq-hub-lang-last';
// A language goes into URLs as is, so only a language code.
const HUB_LANG_PATTERN = /^[\w-]{1,20}$/;

export type HubFrameTheme = 'dark' | 'light';

type HubWindow = Window & {
  _qdnTheme?: string;
  _qdnLang?: string;
  __torqHubTheme?: string;
  __torqHubLang?: string;
  __torqHubIdentifier?: string | null;
};

function hubWindow(): HubWindow {
  return window as HubWindow;
}

function isHubFrameTheme(value: unknown): value is HubFrameTheme {
  return value === 'dark' || value === 'light';
}

function readSearchParam(key: string): string | null {
  try {
    return new URLSearchParams(window.location.search).get(key);
  } catch {
    return null;
  }
}

function readSession(key: string): string | null {
  try {
    return window.sessionStorage.getItem(key);
  } catch {
    return null;
  }
}

function writeSession(key: string, value: string) {
  try {
    window.sessionStorage.setItem(key, value);
  } catch {
    // Storage blocked: this document still has the window value.
  }
}

function readLocal(key: string): string | null {
  try {
    return window.localStorage.getItem(key);
  } catch {
    return null;
  }
}

function writeLocal(key: string, value: string) {
  try {
    window.localStorage.setItem(key, value);
  } catch {
    // Storage blocked: this tab still has its own copy.
  }
}

/**
 * Hub's dark or light, as Hub opened this frame or last said, else as Hub
 * last told Torq on this device. Never the node's `_qdnTheme`: a URL without
 * `?theme=` (a reload after Torq tidied its URL) gets "light" from the node
 * whatever Hub shows. Keep in sync with the boot script in index.html.
 */
export function readHubFrameTheme(): HubFrameTheme {
  if (typeof window === 'undefined') return 'dark';
  const remembered = hubWindow().__torqHubTheme;
  if (isHubFrameTheme(remembered)) return remembered;
  const fromUrl = readSearchParam('theme');
  if (isHubFrameTheme(fromUrl)) return fromUrl;
  const stored = readSession(HUB_THEME_STORAGE_KEY);
  if (isHubFrameTheme(stored)) return stored;
  const last = readLocal(HUB_THEME_LAST_KEY);
  if (isHubFrameTheme(last)) return last;
  return 'dark';
}

/** Hub's language, found the same way as its theme. */
export function readHubLang(): string {
  if (typeof window === 'undefined') return 'en';
  const win = hubWindow();
  const last = readLocal(HUB_LANG_LAST_KEY);
  return (
    win.__torqHubLang ||
    readSearchParam('lang') ||
    readSession(HUB_LANG_STORAGE_KEY) ||
    (last && HUB_LANG_PATTERN.test(last) ? last : '') ||
    win._qdnLang ||
    'en'
  );
}

/** The identifier Hub opened this frame with, or '' as Hub sends for none. */
export function readHubIdentifier(): string {
  if (typeof window === 'undefined') return '';
  return hubWindow().__torqHubIdentifier ?? '';
}

/** Hub changed its theme: Torq loaded again must open in it too. */
export function rememberHubFrameTheme(theme: HubFrameTheme) {
  if (typeof window === 'undefined') return;
  const win = hubWindow();
  win.__torqHubTheme = theme;
  // q-apps.js adds _qdnTheme and _qdnLang to the links it builds.
  win._qdnTheme = theme;
  writeSession(HUB_THEME_STORAGE_KEY, theme);
  writeLocal(HUB_THEME_LAST_KEY, theme);
}

/** Hub changed its language: Torq loaded again must open in it too. */
export function rememberHubLang(lang: string) {
  if (typeof window === 'undefined') return;
  if (!HUB_LANG_PATTERN.test(lang)) return;
  const win = hubWindow();
  win.__torqHubLang = lang;
  win._qdnLang = lang;
  writeSession(HUB_LANG_STORAGE_KEY, lang);
  writeLocal(HUB_LANG_LAST_KEY, lang);
}

export function readStoredUiTheme(): TorqUiThemeId {
  if (typeof window === 'undefined') return UI_THEME_HUB;
  try {
    const raw = window.localStorage.getItem(UI_THEME_STORAGE_KEY);
    if (!raw) return UI_THEME_HUB;
    const parsed = JSON.parse(raw);
    return isUiThemeId(parsed) ? parsed : UI_THEME_HUB;
  } catch {
    return UI_THEME_HUB;
  }
}

/** The viewer's light or dark choice in Settings, kept on this device. */
export function readStoredColorMode(): ColorModeChoice {
  if (typeof window === 'undefined') return 'hub';
  try {
    const raw = window.localStorage.getItem(COLOR_MODE_STORAGE_KEY);
    return raw ? normalizeColorMode(JSON.parse(raw)) : 'hub';
  } catch {
    return 'hub';
  }
}

/**
 * Light or dark as Torq paints it: White is always light, then the viewer's
 * choice in Settings, then Hub's. Keep in sync with the boot script in
 * index.html.
 */
export function paintedMode(
  hubMode: HubFrameTheme,
  ui: TorqUiThemeId,
  choice: ColorModeChoice
): HubFrameTheme {
  if (ui === UI_THEME_WHITE) return 'light';
  return choice === 'hub' ? hubMode : choice;
}

/**
 * The page colour before React paints, while Hub shows `hubMode`. Keep in
 * sync with the boot script in index.html.
 */
export function bootBackground(
  hubMode: HubFrameTheme,
  ui: TorqUiThemeId = UI_THEME_HUB,
  choice: ColorModeChoice = readStoredColorMode()
): string {
  return modeBackground(paintedMode(hubMode, ui, choice), ui);
}

function modeBackground(mode: HubFrameTheme, ui: TorqUiThemeId): string {
  if (ui === UI_THEME_WHITE) return '#ffffff';
  if (ui === UI_THEME_X) return mode === 'light' ? '#ffffff' : '#000000';
  if (mode === 'light') {
    return ui === UI_THEME_QUITTER ? '#f7f9fc' : '#EEE7DC';
  }
  return ui === UI_THEME_QUITTER ? '#15202b' : '#0E0F14';
}

/** GO 3.0 and Hub both host the Q-app in an iframe shorter than the device screen. */
export function isEmbeddedFrame(win: Window = window): boolean {
  try {
    return win.parent !== win;
  } catch {
    return true;
  }
}

export function embeddedAppHeight(framed: boolean, innerHeight = 0): string {
  if (!framed) return '100dvh';
  if (innerHeight > 0) return `${Math.round(innerHeight)}px`;
  return '100%';
}

export function applyEmbeddedFrame(win: Window = window) {
  if (typeof win.document === 'undefined') return;
  const framed = isEmbeddedFrame(win);
  const root = win.document.documentElement;
  root.classList.toggle('torq-framed', framed);
  const innerHeight = framed ? win.innerHeight : 0;
  root.style.setProperty(
    '--torq-app-height',
    embeddedAppHeight(framed, innerHeight)
  );
}

/** Hub resizes the iframe; keep both side columns as tall as that frame. */
export function watchEmbeddedFrame(win: Window = window): () => void {
  const apply = () => applyEmbeddedFrame(win);
  apply();
  win.addEventListener('resize', apply);
  return () => win.removeEventListener('resize', apply);
}

/** Paints the page in `mode`, by default the light or dark Torq would pick. */
export function applyDocumentChrome(
  mode?: HubFrameTheme,
  ui: TorqUiThemeId = readStoredUiTheme()
) {
  if (typeof document === 'undefined') return;
  const painted =
    mode ?? paintedMode(readHubFrameTheme(), ui, readStoredColorMode());
  const background = modeBackground(painted, ui);
  const root = document.documentElement;
  root.setAttribute('data-theme', painted);
  root.setAttribute('data-ui-theme', ui);
  root.style.colorScheme = painted;
  root.style.background = background;
  if (document.body) {
    document.body.style.background = background;
  }
}

const HUB_CHROME_QUERY = new Set([
  'theme',
  'lang',
  'identifier',
  'time',
  'isManualNavigation',
]);

/** Drop Hub iframe chrome (`theme`, `lang`, `identifier`, `time`) from the visible URL. */
export function stripHubChromeSearch(): string {
  if (typeof window === 'undefined') return '';
  try {
    const url = new URL(window.location.href);
    const kept = new URLSearchParams();
    url.searchParams.forEach((value, key) => {
      if (!HUB_CHROME_QUERY.has(key)) kept.append(key, value);
    });
    const search = kept.toString();
    const cleaned = `${url.pathname}${search ? `?${search}` : ''}${url.hash}`;
    const current = `${window.location.pathname}${window.location.search}${window.location.hash}`;
    if (cleaned !== current) {
      window.history.replaceState(window.history.state, '', cleaned);
    }
    return cleaned;
  } catch {
    return `${window.location.pathname}${window.location.search}${window.location.hash}`;
  }
}

export function ensureQdnBaseHref(): string {
  if (typeof document === 'undefined') return '';
  const base = resolveQdnBase();
  if (!base) return '';
  const href = `${base}/`;
  let tag = document.querySelector('base');
  if (!tag) {
    tag = document.createElement('base');
    document.head.insertBefore(tag, document.head.firstChild);
  }
  if (tag.getAttribute('href') !== href) {
    tag.setAttribute('href', href);
  }
  return href;
}

/** Hub refresh concatenates this path, then appends `?theme&identifier&time`. */
export function hubRefreshRenderUrl(
  service: string,
  name: string,
  path: string,
  extras: { theme?: string; lang?: string; identifier?: string; time?: string | number } = {}
): string {
  const theme = extras.theme ?? 'dark';
  const lang = extras.lang ?? 'en';
  const identifier = extras.identifier ?? '';
  const time = extras.time ?? 1;
  return `/render/${service}/${name}${path ?? ''}?theme=${theme}&lang=${lang}&identifier=${identifier}&time=${time}`;
}
