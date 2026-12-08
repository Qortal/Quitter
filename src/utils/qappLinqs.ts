import { cached, rawJson, textField } from './qappData';

/**
 * Linqs (Mugician's link-in-bio Q-App, checked against the build published
 * 2026-12-07). A page is JSON `linqs_profile` under the name it belongs to,
 * `{ v: 1, app: 'linqs', title, bio, emoji, theme, blocks, socials, pay }`,
 * and the app opens one at `qortal://APP/Linqs/<name>` (also `/@<name>` or
 * `?u=<name>`).
 */

export type LinqsLink = { kind: 'linqs-page'; url: string; name: string };

export function parseLinqsLink(url: string, parts: string[]): LinqsLink | null {
  // Linqs takes the first path part as the name, unless it looks like a file.
  const first = (parts[0] || '').replace(/^@/, '').trim();
  if (first && !first.includes('.')) {
    return { kind: 'linqs-page', url, name: first.slice(0, 40) };
  }
  const asked = /[?&]u=([^&#\s]{1,120})/.exec(url);
  if (!parts.length && asked) {
    let name = asked[1];
    try {
      name = decodeURIComponent(name);
    } catch {
      // Left as written.
    }
    name = name.trim();
    if (name) return { kind: 'linqs-page', url, name: name.slice(0, 40) };
  }
  return null;
}

export interface LinqsTheme {
  bg: string;
  bg2: string;
  text: string;
  card: string;
  cardText: string;
  accent: string;
  /** pill, rounded, square, outline, glass, hard or soft */
  button: string;
  /** sans, serif, mono, rounded or display */
  font: string;
  /** The page's background picture, an IMAGE on QDN. */
  image?: string;
  /** 0–85: how much the picture is darkened. */
  dim: number;
  /** 0–100: how solid the link buttons are over the background. */
  cardAlpha: number;
}

export type LinqsBlock =
  | { kind: 'link'; title: string; icon: string; featured: boolean }
  | { kind: 'header'; title: string }
  | { kind: 'tip'; title: string }
  | { kind: 'paid'; title: string; icon: string; price: string }
  | { kind: 'goal'; title: string; target: string }
  | { kind: 'contact'; title: string }
  | { kind: 'group'; title: string };

export interface LinqsPageDetails {
  name: string;
  title: string;
  bio: string;
  emoji: string;
  theme: LinqsTheme;
  /** What the page shows, in its order: links, tips, paid unlocks, goals. */
  blocks: LinqsBlock[];
  /** Coins it takes tips in, QORT first. */
  coins: string[];
  updated: number;
}

const DEFAULT_THEME: LinqsTheme = {
  bg: '#0c0e14',
  bg2: '#1c2340',
  text: '#eef0f6',
  card: '#ffffff',
  cardText: '#0c0e14',
  accent: '#8be9fd',
  button: 'pill',
  font: 'sans',
  dim: 35,
  cardAlpha: 100,
};

const BUTTONS = [
  'pill',
  'rounded',
  'square',
  'outline',
  'glass',
  'hard',
  'soft',
];
const FONTS = ['sans', 'serif', 'mono', 'rounded', 'display'];
const COINS = ['QORT', 'BTC', 'LTC', 'DOGE', 'DGB', 'RVN', 'ARRR'];

function color(value: unknown, fallback: string): string {
  return typeof value === 'string' && /^#[0-9a-f]{6}$/i.test(value)
    ? value.toLowerCase()
    : fallback;
}

function oneOf(value: unknown, list: string[], fallback: string): string {
  return typeof value === 'string' && list.includes(value) ? value : fallback;
}

function clamp(value: unknown, low: number, high: number, fallback: number) {
  const number = Math.round(Number(value));
  return Number.isFinite(number)
    ? Math.max(low, Math.min(high, number))
    : fallback;
}

/** An emoji or two, as Linqs keeps them: never control characters. */
function glyph(value: unknown): string {
  if (typeof value !== 'string') return '';
  const text = Array.from(value.trim())
    .slice(0, 8)
    .join('')
    // eslint-disable-next-line no-control-regex
    .replace(/[\u0000-\u001f]/g, '');
  return /\uFFFD/.test(text) || /^(?:\?|\uFE0F|\s)*$/.test(text) ? '' : text;
}

/** Only a picture on QDN, never a free URL. */
function imageUrl(ref: unknown): string | undefined {
  if (!ref || typeof ref !== 'object') return undefined;
  const { name, identifier } = ref as { name?: unknown; identifier?: unknown };
  const owner = textField(name, 40);
  const id = typeof identifier === 'string' ? identifier : '';
  if (!owner || /[/?#]/.test(owner) || !/^[A-Za-z0-9_.~-]{1,64}$/.test(id)) {
    return undefined;
  }
  return `/arbitrary/IMAGE/${encodeURIComponent(owner)}/${encodeURIComponent(id)}`;
}

export function linqsTheme(raw: unknown): LinqsTheme {
  const theme = (raw && typeof raw === 'object' ? raw : {}) as Record<
    string,
    unknown
  >;
  const image = theme.bgStyle === 'image' ? imageUrl(theme.bgImage) : undefined;
  return {
    bg: color(theme.bg, DEFAULT_THEME.bg),
    bg2: color(theme.bg2, DEFAULT_THEME.bg2),
    text: color(theme.text, DEFAULT_THEME.text),
    card: color(theme.card, DEFAULT_THEME.card),
    cardText: color(theme.cardText, DEFAULT_THEME.cardText),
    accent: color(theme.accent, DEFAULT_THEME.accent),
    button: oneOf(theme.button, BUTTONS, DEFAULT_THEME.button),
    font: oneOf(theme.font, FONTS, DEFAULT_THEME.font),
    ...(image ? { image } : {}),
    dim: clamp(theme.bgDim, 0, 85, DEFAULT_THEME.dim),
    cardAlpha: clamp(theme.cardAlpha, 0, 100, DEFAULT_THEME.cardAlpha),
  };
}

/** A block shows while it isn't hidden and is inside its from–until window. */
function isLive(block: Record<string, unknown>, now: number): boolean {
  if (block.hidden) return false;
  const from = Number(block.from) || 0;
  const until = Number(block.until) || 0;
  if (from && now < from) return false;
  if (until && now > until) return false;
  return true;
}

function amountText(value: unknown): string {
  const number = Number(value);
  if (!Number.isFinite(number) || number <= 0) return '';
  return number.toLocaleString(undefined, { maximumFractionDigits: 8 });
}

export function linqsBlocks(raw: unknown, now = Date.now()): LinqsBlock[] {
  if (!Array.isArray(raw)) return [];
  const blocks: LinqsBlock[] = [];
  for (const item of raw.slice(0, 80)) {
    if (!item || typeof item !== 'object') continue;
    const block = item as Record<string, unknown>;
    if (!isLive(block, now)) continue;
    switch (block.type) {
      case 'link': {
        const url = textField(block.url, 600);
        if (!url) break;
        blocks.push({
          kind: 'link',
          title: textField(block.title, 80) || url.slice(0, 80),
          icon: glyph(block.icon),
          featured: block.style === 'featured',
        });
        break;
      }
      case 'header': {
        const title = textField(block.title, 60);
        if (title) blocks.push({ kind: 'header', title });
        break;
      }
      case 'tip':
        blocks.push({
          kind: 'tip',
          title: textField(block.title, 60) || 'Support me',
        });
        break;
      case 'paid': {
        const price = amountText(block.price);
        if (!price) break;
        blocks.push({
          kind: 'paid',
          title: textField(block.title, 80) || 'Unlock',
          icon: glyph(block.icon),
          price,
        });
        break;
      }
      case 'goal': {
        const target = amountText(block.target);
        if (!target) break;
        blocks.push({
          kind: 'goal',
          title: textField(block.title, 80) || 'Goal',
          target,
        });
        break;
      }
      case 'contact':
        blocks.push({
          kind: 'contact',
          title: textField(block.title, 60) || 'Write to me',
        });
        break;
      case 'group': {
        const id = Math.floor(Number(block.groupId));
        if (!(id > 0)) break;
        blocks.push({
          kind: 'group',
          title: textField(block.title, 80) || `Group ${id}`,
        });
        break;
      }
      default:
        break;
    }
  }
  return blocks;
}

/** The coins a page takes tips in: QORT unless turned off, then its wallets. */
export function linqsCoins(pay: unknown): string[] {
  const coins = (pay && typeof pay === 'object' ? pay : {}) as {
    coins?: Record<string, unknown>;
  };
  const listed =
    coins.coins && typeof coins.coins === 'object' ? coins.coins : {};
  return COINS.filter((coin) =>
    coin === 'QORT'
      ? listed.QORT !== false
      : typeof listed[coin] === 'string' &&
        /^[A-Za-z0-9:]{20,120}$/.test(listed[coin] as string)
  );
}

export function parseLinqsPage(
  name: string,
  data: unknown,
  now = Date.now()
): LinqsPageDetails | null {
  if (!data || typeof data !== 'object' || Array.isArray(data)) return null;
  const page = data as Record<string, unknown>;
  if (page.app !== 'linqs' || Number(page.v) !== 1) return null;
  // The name as registered, when the page names the same one.
  const own = textField(page.name, 40);
  const shown = own.toLowerCase() === name.toLowerCase() ? own : name;
  return {
    name: shown,
    title: textField(page.title, 60) || shown,
    bio: textField(page.bio, 280),
    emoji: glyph(page.emoji),
    theme: linqsTheme(page.theme),
    blocks: linqsBlocks(page.blocks, now),
    coins: linqsCoins(page.pay),
    updated: Number(page.updated) || 0,
  };
}

export function loadLinqsPage(name: string): Promise<LinqsPageDetails | null> {
  return cached(`linqs:${name.toLowerCase()}`, async () =>
    parseLinqsPage(name, await rawJson('JSON', name, 'linqs_profile'))
  );
}
