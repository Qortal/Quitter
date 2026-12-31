/**
 * Links into Q-Mintership (`qortal://APP/Q-Mintership/…`), and the Explorer
 * links Torq's chain cards open.
 *
 * Q-Mintership 4.0.0 is the app first published as Q-Mintership+, so links
 * naming Q-Mintership+ read the same and open in Q-Mintership. The paths are
 * Q-Mintership's own routes (its `src/routes/paths.ts`).
 */

export const QMINTERSHIP_APP = 'Q-Mintership';
const BASE = `qortal://APP/${QMINTERSHIP_APP}`;

const LINK_RE =
  /^qortal:\/\/APP\/(Q-Mintership\+?)(?=$|[/?#])([^?#\s]*)(\?[^#\s]*)?/i;
const ADDRESS_RE = /^[QA][1-9A-HJ-NP-Za-km-z]{33}$/;
const SIGNATURE_RE = /^[1-9A-HJ-NP-Za-km-z]{80,100}$/;

export const EXPLORER_TABS = [
  'overview',
  'connections',
  'transactions',
  'trades',
  'assets',
  'mintership',
  'names',
] as const;
export type ExplorerTab = (typeof EXPLORER_TABS)[number];

/** + Propose's pages, by the slug in their path. */
export const PROPOSE_KINDS = {
  'remove-member': 'Remove a member',
  'decline-join-request': 'Decline a join request',
  ban: 'Ban an account',
  'make-minter-admin': 'Make a Minter Admin',
  'remove-minter-admin': 'Remove a Minter Admin',
  'lift-ban': 'Lift a ban',
  'cancel-invite': 'Cancel an approved invite',
  'ask-minter-admins': 'Ask the Minter Admins',
} as const;
export type ProposeKind = keyof typeof PROPOSE_KINDS;

export type QMintershipSection =
  | 'history'
  | 'activity'
  | 'explorer'
  | 'transactions'
  | 'settings';

export type QMintershipPage =
  /** Home, Nominations or Decisions: what is open now. */
  | { page: 'board'; view: 'home' | 'nominations' | 'decisions' }
  | { page: 'nomination'; who: string }
  | { page: 'decision'; signature: string }
  | { page: 'admin-poll'; id: string }
  | { page: 'comment'; name: string; identifier: string }
  | { page: 'account'; who: string; tab: ExplorerTab }
  | { page: 'tx'; signature: string }
  | { page: 'block'; height: number }
  | { page: 'legacy-card'; identifier: string }
  /** `who` is empty for the form on its own. */
  | { page: 'nominate'; who: string }
  | { page: 'propose'; kind: ProposeKind; who: string }
  | { page: 'compare'; addresses: string[] }
  | { page: 'sponsees'; address: string }
  | { page: 'funded'; address: string }
  | { page: 'section'; section: QMintershipSection };

export type QMintershipLink = QMintershipPage & {
  url: string;
  /** The same page in Q-Mintership, for a link that names Q-Mintership+. */
  openUrl: string;
};

function decodePart(part: string): string {
  try {
    return decodeURIComponent(part);
  } catch {
    return part;
  }
}

function stripTrailing(url: string): string {
  return url.trim().replace(/[.,;:!?)\]]+$/, '');
}

/** The page a path and query open, as Q-Mintership's router reads them. */
function pageOf(parts: string[], params: URLSearchParams): QMintershipPage {
  const [first = '', second = '', third = ''] = parts;
  const legacyDecision = params.get('d');
  switch (first) {
    case '':
      return legacyDecision
        ? { page: 'decision', signature: legacyDecision }
        : { page: 'board', view: 'home' };
    case 'nominations':
    case 'minters':
      return second && first === 'nominations'
        ? { page: 'nomination', who: second }
        : { page: 'board', view: 'nominations' };
    case 'decisions':
      if (second === 'polls' && third) return { page: 'admin-poll', id: third };
      if (second && second !== 'polls') {
        return { page: 'decision', signature: second };
      }
      if (legacyDecision)
        return { page: 'decision', signature: legacyDecision };
      return {
        page: 'board',
        view:
          params.get('show') === 'nominations' ? 'nominations' : 'decisions',
      };
    case 'people':
      return second
        ? { page: 'account', who: second, tab: 'mintership' }
        : { page: 'board', view: 'home' };
    case 'comments':
      return second && third
        ? { page: 'comment', name: second, identifier: third }
        : { page: 'board', view: 'home' };
    case 'history':
      return second === 'card' && third
        ? { page: 'legacy-card', identifier: third }
        : { page: 'section', section: 'history' };
    case 'nominate':
      return { page: 'nominate', who: params.get('who') || '' };
    case 'propose': {
      const kind = second as ProposeKind;
      return kind in PROPOSE_KINDS
        ? { page: 'propose', kind, who: params.get('who') || '' }
        : { page: 'board', view: 'decisions' };
    }
    case 'activity':
    case 'stats':
      return { page: 'section', section: 'activity' };
    case 'settings':
      return { page: 'section', section: 'settings' };
    case 'explorer':
      return explorerPageOf(parts.slice(1), params);
    default:
      // Q-Mintership opens Home for a path it doesn't know.
      return { page: 'board', view: 'home' };
  }
}

function explorerPageOf(
  parts: string[],
  params: URLSearchParams
): QMintershipPage {
  const [view = '', first = '', second = ''] = parts;
  switch (view) {
    case 'account': {
      if (!first) break;
      const tab = (EXPLORER_TABS as readonly string[]).includes(second)
        ? (second as ExplorerTab)
        : 'overview';
      return { page: 'account', who: first, tab };
    }
    case 'tx':
      if (first) return { page: 'tx', signature: first };
      break;
    case 'transactions': {
      // One block: `?type=all&blocks=from-<height>&span=1`.
      const from = /^from-(\d{1,10})$/.exec(params.get('blocks') || '');
      const height = from ? Number(from[1]) : 0;
      if (height > 0 && params.get('span') === '1') {
        return { page: 'block', height };
      }
      return { page: 'section', section: 'transactions' };
    }
    case 'activity':
      return { page: 'section', section: 'activity' };
    case 'compare': {
      const addresses = parts.slice(1).filter((part) => ADDRESS_RE.test(part));
      if (addresses.length >= 2) {
        return { page: 'compare', addresses: addresses.slice(0, 4) };
      }
      break;
    }
    case 'sponsees':
    case 'funded':
      if (first) return { page: view, address: first };
      break;
  }
  return { page: 'section', section: 'explorer' };
}

export function parseQMintershipLink(input: string): QMintershipLink | null {
  const url = stripTrailing(String(input || ''));
  const match = LINK_RE.exec(url);
  if (!match) return null;
  const parts = (match[2] || '')
    .split('/')
    .filter(Boolean)
    .map((part) => decodePart(part).trim());
  const params = new URLSearchParams(match[3] || '');
  const page = pageOf(parts, params);
  if (page.page === 'tx' && !SIGNATURE_RE.test(page.signature)) return null;
  if (page.page === 'decision' && !SIGNATURE_RE.test(page.signature)) {
    return null;
  }
  const openUrl = url.replace(
    /^(qortal:\/\/APP\/)[^/?#\s]+/i,
    `$1${QMINTERSHIP_APP}`
  );
  return { ...page, url, openUrl } as QMintershipLink;
}

export function isQMintershipLink(url: string): boolean {
  return parseQMintershipLink(url) !== null;
}

// ---------------------------------------------------------------------------
// Links Torq builds

/** One transaction in Q-Mintership's Explorer. */
export function explorerTxLink(signature: string): string {
  return `${BASE}/explorer/tx/${encodeURIComponent(signature)}`;
}

/** An account (or a trade's AT) in Q-Mintership's Explorer. */
export function explorerAccountLink(
  address: string,
  tab?: ExplorerTab
): string {
  const base = `${BASE}/explorer/account/${encodeURIComponent(address)}`;
  return tab && tab !== 'overview' ? `${base}/${tab}` : base;
}

/** Every transaction of one block, in Q-Mintership's Explorer. */
export function explorerBlockLink(height: number): string {
  return `${BASE}/explorer/transactions?type=all&blocks=from-${height}&span=1&order=oldest`;
}

/** One person's nomination, with every round. */
export function nominationLink(address: string): string {
  return `${BASE}/nominations/${encodeURIComponent(address)}`;
}

/** One decision, waiting or decided. */
export function decisionLink(signature: string): string {
  return `${BASE}/decisions/${encodeURIComponent(signature)}`;
}

export function isAccountAddress(value: string): boolean {
  return ADDRESS_RE.test(value);
}
