import {
  cached,
  getJson,
  numberField,
  rawJson,
  searchCore,
  textField,
  type SearchRow,
} from './qappData';
import { decodeLinkPart } from './qtubeLinks';

/**
 * QCV: anyone's CV, made from what is public on the chain and QDN. It shares
 * `qortal://APP/QCV/cv/<name or address>` and `qortal://APP/QCV/pinned`.
 *
 * An account pins its own CV as JSON `qcv-cv` under its primary name, with
 * what it wrote about itself, its links and up to three pictures and, in newer
 * pins, a saved copy of the slow parts (its transactions and its work). Its owner writes that copy, so the
 * level, the blocks and the MINTER group are always read from the chain.
 * As in QCV: only primary names, and no balances, votes or verdicts.
 */

export type QcvLink =
  | { kind: 'qcv-cv'; url: string; who: string }
  | { kind: 'qcv-pinned'; url: string };

/** `parts` is the path after `qortal://APP/QCV`, decoded. */
export function parseQcvLink(url: string, parts: string[]): QcvLink | null {
  const page = (parts[0] || '').toLowerCase();
  if (page === 'pinned') return { kind: 'qcv-pinned', url };
  const who = page === 'cv' ? parts.slice(1).join('/').trim() : '';
  return who ? { kind: 'qcv-cv', url, who } : null;
}

const PIN_IDENTIFIER = 'qcv-cv';
const PIN_SCHEMA = 'qcv-pinned-cv-v1';
const ABOUT_MAX = 1000;
const MINTER_GROUP = 694;

const ADDRESS_RE = /^Q[1-9A-HJ-NP-Za-km-z]{33}$/;

/** Someone else's words: line breaks kept, control and direction marks not. */
function cleanText(value: unknown, max: number): string {
  return textField(value, max * 2)
    .replace(/\r\n?/g, '\n')
    .replace(
      // eslint-disable-next-line no-control-regex
      /[\u0000-\u0009\u000b-\u001f\u007f\u202a-\u202e\u2066-\u2069]/g,
      ' '
    )
    .replace(/\n{3,}/g, '\n\n')
    .trim()
    .slice(0, max);
}

const positive = (value: unknown): number =>
  Math.max(0, numberField(value) ?? 0);

// ---------------------------------------------------------------------------
// Work on QDN

export interface QcvWork {
  /** Where it was published: "Q-Tube", or QDN itself for plain files. */
  on: string;
  /** The app's registered name, for its picture. */
  logo: string | null;
  /** "video", "videos". */
  one: string;
  many: string;
  count: number;
}

export interface QcvSite {
  kind: 'app' | 'website';
  name: string;
}

type WorkKind = Omit<QcvWork, 'count'>;

const kind = (one: string, on: string, logo: string | null = on): WorkKind => ({
  on,
  logo,
  one,
  many: `${one}s`,
});

/** By the names QCV keeps them under in a saved copy. */
const WORK_KINDS: Record<string, WorkKind> = {
  'Q-Tube': kind('video', 'Q-Tube'),
  'Q-Tube playlists': kind('playlist', 'Q-Tube'),
  Torq: kind('post', 'Torq'),
  'Q-Blog': kind('post', 'Q-Blog'),
  SubWire: kind('article', 'SubWire'),
  'Q-Share': kind('file', 'Q-Share'),
  'Q-Music': kind('track', 'Q-Music'),
  'Ear-Bump': kind('track', 'Ear-Bump'),
  'Q-Fund': kind('campaign', 'Q-Fund'),
  'Q-Shop': kind('shop', 'Q-Shop'),
  'Q-Podcasts': kind('episode', 'Q-Podcasts'),
  Files: kind('file', 'QDN', 'Q-Manager'),
  Audio: kind('recording', 'QDN', null),
};

// Parts of other things, never work of their own.
const PART_OF_ANOTHER =
  /_metadata|_thumb|_cover|_preview|_cm_|_like_|_profile|datacontainer|^idx[-_]/;

/** The app a publish is a piece of work in, told as QCV does; '' for none. */
export function qcvWorkOf(service: string, identifier: string): string {
  const id = identifier.trim();
  const low = id.toLowerCase();
  if (!id || low === 'default' || service.endsWith('_PRIVATE')) return '';
  if (low.startsWith('qtube_playlist_')) {
    return low.includes('_cm_') ? '' : 'Q-Tube playlists';
  }
  if (PART_OF_ANOTHER.test(low)) return '';
  // Torq and SubWire hash the app and the kind of thing into the identifier.
  const [app, entity] = id.split('-');
  if (app === 'MhNiRYdzkaP9dz') {
    return service === 'DOCUMENT' && entity === 'kX47dT' ? 'Torq' : '';
  }
  if (app === '7l1NGsWiY0SgPb') {
    return service === 'DOCUMENT' &&
      (entity === 'FJVWQM' || entity === 'eEGFM7')
      ? 'SubWire'
      : '';
  }
  switch (service) {
    case 'VIDEO':
      return low.startsWith('qtube_') ? 'Q-Tube' : '';
    case 'PODCAST':
      return low.startsWith('qpodcasts-episode-') ? 'Q-Podcasts' : '';
    case 'BLOG_POST':
      return low.includes('-post-') ? 'Q-Blog' : '';
    case 'AUDIO':
      if (low.startsWith('enjoymusic')) return 'Q-Music';
      return low.startsWith('earbump') ? 'Ear-Bump' : 'Audio';
    case 'FILE':
    case 'FILES':
      if (low.startsWith('qms-') || low.startsWith('grp-')) return '';
      return low.startsWith('qshare_file_') ? 'Q-Share' : 'Files';
    case 'STORE':
      return low.startsWith('q-store-general-') ? 'Q-Shop' : '';
    case 'DOCUMENT':
      return low.startsWith('q-fund_crowdfund_') ? 'Q-Fund' : '';
    default:
      return '';
  }
}

/** A site or app named as a test ("Q-Trade-TESTING") isn't shown as work. */
const isTestName = (name: string) =>
  /(^|[-_ .])test(ing)?($|[-_ .\d])/i.test(name);

export interface QcvWorkList {
  sites: QcvSite[];
  apps: QcvWork[];
  total: number;
  /** Only the newest publishes were read: totals are "at least". */
  capped: boolean;
}

/** Sorts publishes into sites and work by app, the most first. */
export function qcvWorkList(rows: SearchRow[], capped = false): QcvWorkList {
  const sites = new Map<string, QcvSite & { since: number }>();
  const counts = new Map<string, number>();
  const seen = new Set<string>();
  for (const row of rows) {
    const name = (row.name || '').trim();
    const service = (row.service || '').toUpperCase();
    const identifier = (row.identifier || '').trim();
    const key = `${name}\n${service}\n${identifier}`;
    // 32 bytes is what a delete leaves.
    if (!name || row.size === 32 || seen.has(key)) continue;
    seen.add(key);
    if (service === 'APP' || service === 'WEBSITE') {
      if (isTestName(name)) continue;
      const since = row.created || row.updated || 0;
      const site = sites.get(`${service}\n${name}`);
      sites.set(`${service}\n${name}`, {
        kind: service === 'APP' ? 'app' : 'website',
        name,
        since: site ? Math.min(site.since, since) : since,
      });
      continue;
    }
    const app = qcvWorkOf(service, identifier);
    if (app) counts.set(app, (counts.get(app) ?? 0) + 1);
  }
  const apps = [...counts]
    .map(([app, count]) => ({ ...WORK_KINDS[app], count }))
    .sort((a, b) => b.count - a.count);
  return {
    sites: [...sites.values()]
      .sort((a, b) =>
        a.kind === b.kind ? a.since - b.since : a.kind === 'app' ? -1 : 1
      )
      .map(({ kind: siteKind, name }) => ({ kind: siteKind, name })),
    apps,
    total: sites.size + apps.reduce((sum, app) => sum + app.count, 0),
    capped,
  };
}

// ---------------------------------------------------------------------------
// The saved copy

export interface QcvSavedCopy {
  /** When it was saved: it knows nothing of what came after. */
  at: number;
  /** Transactions the account made. */
  made: number;
  /** Only the newest ones were read. */
  capped: boolean;
  /** On how many different days. */
  days: number;
  firstSeen: number;
  /** Transactions by month since year 0 (UTC), oldest first. */
  months: Array<[number, number]>;
  work: QcvWorkList;
}

const rowsOf = (value: unknown, max: number): unknown[][] =>
  Array.isArray(value)
    ? value.slice(0, max).filter((row): row is unknown[] => Array.isArray(row))
    : [];

/** QCV's saved copy; null when it isn't one. Anyone can publish anything. */
export function readQcvSavedCopy(value: unknown): QcvSavedCopy | null {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return null;
  const copy = value as Record<string, unknown>;
  if (!positive(copy.at) || !Array.isArray(copy.months)) return null;
  const sites = rowsOf(copy.sites, 200)
    .map(([siteKind, name]) => ({
      kind: siteKind === 'app' ? ('app' as const) : ('website' as const),
      name: cleanText(name, 80),
    }))
    .filter((site) => site.name);
  const apps = rowsOf(copy.apps, 50).flatMap(([app, count]) => {
    const name = typeof app === 'string' ? app : '';
    return Object.prototype.hasOwnProperty.call(WORK_KINDS, name) &&
      positive(count)
      ? [{ ...WORK_KINDS[name], count: positive(count) }]
      : [];
  });
  return {
    at: Math.min(positive(copy.at), Date.now()),
    made: positive(copy.made),
    capped: copy.capped === true,
    days: positive(copy.days),
    firstSeen: positive(copy.first),
    months: rowsOf(copy.months, 1200)
      .map(([month, count]): [number, number] => [
        positive(month),
        positive(count),
      ])
      // 2009 to 2199: a wild month would stretch the chart for ever.
      .filter(
        ([month, count]) =>
          Number.isInteger(month) && month > 24_100 && month < 26_400 && count
      )
      .sort((a, b) => a[0] - b[0]),
    work: {
      sites,
      apps,
      total:
        positive(copy.works) ||
        sites.length + apps.reduce((sum, app) => sum + app.count, 0),
      capped: false,
    },
  };
}

/** Months since year 0 (UTC), as the saved copy counts them. */
function monthIndex(at: number): number {
  const date = new Date(at);
  return date.getUTCFullYear() * 12 + date.getUTCMonth();
}

export interface QcvPeriod {
  start: number;
  count: number;
}

/** The activity up to `until` in equal periods: months, or quarters or years. */
export function qcvPeriods(
  months: Array<[number, number]>,
  until: number
): { unit: 'month' | 'quarter' | 'year'; periods: QcvPeriod[] } {
  const last = monthIndex(until);
  const first = Math.min(last, months[0]?.[0] ?? last);
  const span = last - first + 1;
  const [unit, size] =
    span <= 30
      ? (['month', 1] as const)
      : span <= 120
        ? (['quarter', 3] as const)
        : (['year', 12] as const);
  const counts = new Map(months);
  const periods: QcvPeriod[] = [];
  for (let at = first - (first % size); at <= last; at += size) {
    let count = 0;
    for (let month = at; month < at + size; month += 1) {
      count += counts.get(month) ?? 0;
    }
    periods.push({ start: Date.UTC(Math.floor(at / 12), at % 12, 1), count });
  }
  return { unit, periods };
}

// ---------------------------------------------------------------------------
// Pins

export interface QcvPin {
  name: string;
  address: string;
  about: string;
  pinnedAt: number;
  saved: QcvSavedCopy | null;
  links: QcvPinLink[];
  pictures: QcvPicture[];
}

export interface QcvPinLink {
  title: string;
  url: string;
  /** Where it goes: always shown, since a title can say anything. */
  place: string;
  /** The Q-App or website a Qortal link opens, for its picture. */
  name: string;
}

export interface QcvPicture {
  url: string;
  /** What it shows, in its owner's words. */
  text: string;
}

// Characters that hide or reorder what a link says.
// eslint-disable-next-line no-control-regex
const HIDDEN = /[\u0000-\u001f\u007f\u202a-\u202e\u2066-\u2069]/;
const LINKS_MAX = 6;
const PICTURE_SLOTS = [1, 2, 3];

function readLink(value: unknown): QcvPinLink | null {
  const row = (value ?? {}) as Record<string, unknown>;
  const url = textField(row.url, 301);
  if (!url || url.length > 300 || HIDDEN.test(url)) return null;
  const title = cleanText(row.title, 60).replace(/\s+/g, ' ');
  if (/^qortal:\/\/[^/]/i.test(url)) {
    const path = url.slice(9).replace(/\/+$/, '');
    const place = decodeLinkPart(path);
    // A name can be written encoded, so look again once it is read.
    if (HIDDEN.test(place)) return null;
    const [service, name = ''] = path.split(/[?#]/)[0].split('/');
    const isSite = /^(APP|WEBSITE)$/i.test(service);
    return { title, url, place, name: isSite ? decodeLinkPart(name) : '' };
  }
  try {
    const web = new URL(url);
    if (!/^https?:$/.test(web.protocol)) return null;
    // "https://known-site@other-site" reads as the first, goes to the second.
    if (web.username || web.password) return null;
    const place = web.href.replace(/^https?:\/\/(www\.)?/, '');
    return { title, url: web.href, place: place.replace(/\/$/, ''), name: '' };
  } catch {
    return null;
  }
}

function readLinks(value: unknown): QcvPinLink[] {
  const links = (Array.isArray(value) ? value.slice(0, 30) : [])
    .map(readLink)
    .filter((link): link is QcvPinLink => link !== null);
  return links
    .filter((link, at) => links.findIndex((x) => x.url === link.url) === at)
    .slice(0, LINKS_MAX);
}

/** Up to three, each an IMAGE of its own under the same name. */
function readPictures(name: string, value: unknown): QcvPicture[] {
  const rows = Array.isArray(value) ? value.slice(0, 30) : [];
  return PICTURE_SLOTS.flatMap((slot) => {
    const row = rows.find((picture) => picture?.slot === slot);
    const at = positive(row?.at);
    if (!at) return [];
    // `at` changes with the picture, so a replaced one isn't shown from cache.
    // Not `async`: that answers with an error while the node is fetching it.
    return {
      url: `/arbitrary/IMAGE/${encodeURIComponent(name)}/qcv-picture-${slot}?v=${Math.floor(at)}`,
      text: cleanText(row.text, 120).replace(/\s+/g, ' '),
    };
  });
}

export function readQcvPin(name: string, value: unknown): QcvPin | null {
  if (!value || typeof value !== 'object') return null;
  const record = value as Record<string, unknown>;
  if (record.schema !== PIN_SCHEMA || record.removed === true) return null;
  const address = textField(record.address, 40);
  if (!ADDRESS_RE.test(address)) return null;
  return {
    name,
    address,
    about: cleanText(record.about, ABOUT_MAX),
    pinnedAt: positive(record.pinnedAt) || positive(record.updatedAt),
    saved: readQcvSavedCopy(record.snapshot),
    links: readLinks(record.links),
    pictures: readPictures(name, record.pictures),
  };
}

/** The account's primary name, '' without one. */
function primaryNameOf(address: string): Promise<string> {
  return cached(`qcv:primary:${address}`, async () => {
    const row = await getJson<{ name?: string }>(
      `/names/primary/${encodeURIComponent(address)}`
    );
    return textField(row?.name, 60);
  });
}

async function loadPin(name: string, address: string): Promise<QcvPin | null> {
  const rows = await searchCore({
    service: 'JSON',
    identifier: PIN_IDENTIFIER,
    name,
    exactmatchnames: 'true',
    mode: 'ALL',
    limit: '20',
  });
  if (!rows.some((row) => row.identifier === PIN_IDENTIFIER)) return null;
  const pin = readQcvPin(name, await rawJson('JSON', name, PIN_IDENTIFIER));
  // A name can be sold: its next owner must not get someone else's words.
  return pin?.address === address ? pin : null;
}

export interface QcvPinnedList {
  pins: QcvPin[];
  /** How many CVs are pinned, as far as was looked. */
  total: number;
  more: boolean;
}

const PINNED_READ = 12;
const PINNED_LISTED = 100;

/** The newest pinned CVs. */
export function loadQcvPinned(): Promise<QcvPinnedList> {
  return cached('qcv:pinned', async () => {
    const rows = await searchCore({
      service: 'JSON',
      identifier: PIN_IDENTIFIER,
      mode: 'ALL',
      limit: String(PINNED_LISTED),
      reverse: 'true',
    });
    const names = [
      ...new Set(
        rows
          // An unpinned CV is a short record; only reading it tells.
          .filter((row) => row.name && row.identifier === PIN_IDENTIFIER)
          .map((row) => row.name as string)
      ),
    ];
    const read = await Promise.all(
      names.slice(0, PINNED_READ).map(async (name) => {
        const pin = readQcvPin(
          name,
          await rawJson('JSON', name, PIN_IDENTIFIER).catch(() => null)
        );
        return pin && (await primaryNameOf(pin.address)) === name ? pin : null;
      })
    );
    const pins = read
      .filter((pin): pin is QcvPin => pin !== null)
      .sort((a, b) => b.pinnedAt - a.pinnedAt);
    return {
      pins,
      total: pins.length + Math.max(0, names.length - PINNED_READ),
      more: names.length > PINNED_READ,
    };
  });
}

// ---------------------------------------------------------------------------
// One account

export interface QcvAccount {
  address: string;
  /** Its primary name, '' without one. */
  name: string;
  level: number;
  blocksMinted: number;
  minter: boolean;
  minterAdmin: boolean;
  pin: QcvPin | null;
}

/** What the node answers at once; null for a name or address nobody has. */
export function loadQcvAccount(who: string): Promise<QcvAccount | null> {
  return cached(`qcv:account:${who.toLowerCase()}`, async () => {
    const address = ADDRESS_RE.test(who)
      ? who
      : textField(
          (
            await getJson<{ owner?: string }>(
              `/names/${encodeURIComponent(who)}`
            )
          )?.owner,
          40
        );
    if (!address) return null;
    const [info, groups, name] = await Promise.all([
      getJson<{ level?: number; blocksMinted?: number }>(
        `/addresses/${encodeURIComponent(address)}`
      ),
      getJson<Array<{ groupId?: number; isAdmin?: boolean }>>(
        `/groups/member/${encodeURIComponent(address)}`
      ),
      primaryNameOf(address),
    ]);
    if (!info) return null;
    const minter = Array.isArray(groups)
      ? groups.find((group) => group.groupId === MINTER_GROUP)
      : undefined;
    return {
      address,
      name,
      level: positive(info.level),
      blocksMinted: positive(info.blocksMinted),
      minter: Boolean(minter),
      minterAdmin: minter?.isAdmin === true,
      pin: name ? await loadPin(name, address).catch(() => null) : null,
    };
  });
}

/**
 * The reads that keep the node busy, one after the other in each lane however
 * many cards there are. A browser keeps six connections to the node: a post's
 * pictures and everything else would wait behind them.
 */
const lanes = new Map<string, Promise<unknown>>();

function inTurn<T>(lane: string, read: () => Promise<T>): Promise<T> {
  const turn = (lanes.get(lane) ?? Promise.resolve()).then(read, read);
  lanes.set(
    lane,
    turn.catch(() => undefined)
  );
  return turn;
}

/** The day of the account's first transaction, 0 when it has none. */
export function loadQcvFirstSeen(address: string): Promise<number> {
  return cached(`qcv:first:${address}`, async () => {
    const rows = await inTurn('chain', () =>
      getJson<Array<{ timestamp?: number }>>(
        `/transactions/address/${encodeURIComponent(address)}?limit=1&reverse=false`
      )
    );
    return Array.isArray(rows) ? positive(rows[0]?.timestamp) : 0;
  });
}

/**
 * Where work is found, by service and how its identifiers start. The node
 * answers each of these in milliseconds, but takes seconds to list everything
 * an account published, most of which is messages and parts of other things.
 */
const WORK_PLACES: Array<[service: string, prefix?: string]> = [
  ['APP'],
  ['WEBSITE'],
  ['VIDEO', 'qtube_'],
  ['PLAYLIST', 'qtube_playlist_'],
  ['FILE'],
  ['FILES'],
  ['AUDIO'],
  ['STORE', 'q-store-general-'],
  ['BLOG_POST'],
  ['PODCAST', 'qpodcasts-episode-'],
  ['DOCUMENT', 'MhNiRYdzkaP9dz-kX47dT-'],
  ['DOCUMENT', '7l1NGsWiY0SgPb-'],
  ['DOCUMENT', 'q-fund_crowdfund_'],
];
const WORK_READ = 5000;
/** As many names as one address line can hold. */
const NAMES_LENGTH = 6000;

/** What the account published as work, under all the names it owns. */
export function loadQcvWork(address: string): Promise<QcvWorkList> {
  return cached(`qcv:work:${address}`, async () => {
    const owned = await getJson<Array<{ name?: string }>>(
      `/names/address/${encodeURIComponent(address)}?limit=0`
    );
    let query = '';
    for (const { name } of Array.isArray(owned) ? owned : []) {
      const next = name ? `&name=${encodeURIComponent(name)}` : '';
      if (query.length + next.length < NAMES_LENGTH) query += next;
    }
    if (!query) return qcvWorkList([]);
    let capped = false;
    const found = await inTurn('work', async () => {
      const rows: SearchRow[] = [];
      for (const [service, prefix] of WORK_PLACES) {
        const only = prefix ? `&prefix=true&identifier=${prefix}` : '';
        const page = await getJson<SearchRow[]>(
          `/arbitrary/resources/search?mode=ALL&service=${service}${only}&exactmatchnames=true&excludeblocked=true&limit=${WORK_READ}&reverse=true${query}`
        );
        if (!Array.isArray(page)) throw new Error('The work could not be read');
        capped = capped || page.length >= WORK_READ;
        rows.push(...page);
      }
      return rows;
    });
    if (!found.length) return qcvWorkList([]);
    const bought = await inTurn('chain', () =>
      getJson<Array<{ name?: string; timestamp?: number }>>(
        `/transactions/search?txType=BUY_NAME&address=${encodeURIComponent(address)}&confirmationStatus=CONFIRMED&limit=100&reverse=true`
      )
    );
    // A bought name comes with its last owner's publishes, which aren't its own.
    const since = new Map<string, number>();
    for (const row of Array.isArray(bought) ? bought : []) {
      if (row.name && !since.has(row.name)) {
        since.set(row.name, positive(row.timestamp));
      }
    }
    return qcvWorkList(
      found.filter(
        (row) =>
          (row.created || row.updated || 0) >= (since.get(row.name || '') ?? 0)
      ),
      capped
    );
  });
}
