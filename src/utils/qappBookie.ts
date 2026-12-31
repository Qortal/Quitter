import { cached, searchCore, textField, type SearchRow } from './qappData';

/**
 * Bookie and Bookie Pro (two apps by different authors that read the same
 * data, checked against the builds live on 2026-12-23). Neither opens a
 * game from a link, so a card shows the lines open right now.
 *
 * A bookmaker is any name that publishes lines: one side of one game each, as
 * JSON `bookie-line-<ms>` holding an array with one line, or, for a game's
 * sides published together (since 2026-12-22), `bookie-line-<ms>-<n>` holding
 * the line itself. A bettor pays the bookmaker in QORT and the bookmaker pays
 * winners by hand; nothing is held in escrow. A bookmaker can close a line
 * early with a CHAIN_COMMENT `bookie-close-<the line's number>`; closing one
 * side of a set (`-<n>`) closes the whole set, as in Bookie.
 */

export type BookieApp = 'Bookie' | 'Bookie Pro';

export type BookieLink = { kind: 'bookie-lines'; url: string; app: BookieApp };

export function parseBookieLink(
  url: string,
  app: string,
  parts: string[]
): BookieLink | null {
  if (app === 'bookie') {
    // Bookie routes `/` and `/markets` to the same page; anything else is its 404.
    const route = (parts[0] || '').toLowerCase();
    return parts.length <= 1 && (!route || route === 'markets')
      ? { kind: 'bookie-lines', url, app: 'Bookie' }
      : null;
  }
  if (app === 'bookie pro') {
    return parts.length === 0
      ? { kind: 'bookie-lines', url, app: 'Bookie Pro' }
      : null;
  }
  return null;
}

export interface BookieLine {
  publisher: string;
  identifier: string;
  /** Kick-off, ms. */
  time: number;
  /** The side this line backs: a team, or "DRAW". */
  win: string;
  lose: string | null;
  /** American odds: +312 pays 312 per 100, -395 pays 100 per 395. */
  odds: number;
  minimum: number;
  /** The most the bookmaker takes on this side. */
  maximum: number;
  open: number;
  close: number;
  sport: string;
  home: string;
  away: string;
  gameId: string;
  /** Bookie Pro shows only lines that name the other side and a push. */
  proReady: boolean;
}

function finite(value: unknown): number | null {
  return typeof value === 'number' && Number.isFinite(value) ? value : null;
}

/** One side of a game from a `bookie-line-` resource, as both apps check it. */
export function parseBookieLine(
  publisher: string,
  identifier: string,
  data: unknown
): BookieLine | null {
  const entries: unknown[] = Array.isArray(data) ? data : [data];
  if (entries.length !== 1) return null;
  const line = entries[0] as Record<string, unknown> | null;
  if (!line || typeof line !== 'object') return null;
  const time = finite(line.time);
  const odds = finite(line.odds);
  const minimum = finite(line.minimum);
  const maximum = finite(line.maximum);
  const open = finite(line.open);
  const close = finite(line.close);
  const win = textField(line.win, 80);
  if (
    time === null ||
    odds === null ||
    odds === 0 ||
    minimum === null ||
    maximum === null ||
    maximum <= 0 ||
    open === null ||
    close === null ||
    !win
  ) {
    return null;
  }
  const lose = textField(line.lose, 80) || null;
  return {
    publisher,
    identifier,
    time,
    win,
    lose,
    odds,
    minimum,
    maximum,
    open,
    close,
    sport: textField(line.sport_title, 40),
    home: textField(line.home_team, 80),
    away: textField(line.away_team, 80),
    gameId: textField(line.game_id, 80),
    proReady: typeof line.lose === 'string' && typeof line.push === 'string',
  };
}

/**
 * "1796763579290" of `bookie-line-1796763579290` and of
 * `bookie-line-1796763579290-1`, or null for older ids.
 */
function lineNumber(identifier: string): string | null {
  const match = /^bookie-line-(\d+)(?:-\d+)?$/.exec(identifier);
  return match ? match[1] : null;
}

/**
 * When each line was closed early: its publisher's `bookie-close-<number>`
 * comment, keyed `<publisher>|<number>`.
 */
export function bookieClosings(rows: SearchRow[]): Map<string, number> {
  const closed = new Map<string, number>();
  for (const row of rows) {
    const match = /^bookie-close-(\d+)(?:-\d+)?$/.exec(row.identifier || '');
    const at = Number(row.created) || 0;
    if (!match || !row.name || !at) continue;
    const key = `${row.name}|${match[1]}`;
    closed.set(key, Math.min(closed.get(key) ?? at, at));
  }
  return closed;
}

export interface BookieSide {
  team: string;
  odds: number;
  maximum: number;
}

export interface BookieGame {
  publisher: string;
  sport: string;
  time: number;
  home: string;
  away: string;
  /** Away side, home side, then the draw. */
  sides: BookieSide[];
}

export interface BookieBoard {
  /** Lines open now, across every game. */
  openLines: number;
  /** Their games, the soonest first. */
  games: BookieGame[];
}

function isDraw(team: string): boolean {
  return team.toUpperCase() === 'DRAW';
}

/** The lines still taking bets, grouped into games, the soonest first. */
export function openBookieGames(
  lines: BookieLine[],
  closings: Map<string, number>,
  app: BookieApp,
  now: number
): BookieBoard {
  const open = lines.filter((line) => {
    if (app === 'Bookie Pro' && !line.proReady) return false;
    const number = lineNumber(line.identifier);
    const closedEarly = number
      ? closings.get(`${line.publisher}|${number}`)
      : undefined;
    const closes = Math.min(line.close, closedEarly ?? Infinity);
    return line.open <= now && now < closes;
  });
  const games = new Map<string, BookieLine[]>();
  for (const line of open) {
    const teams = [line.win, line.lose || '']
      .filter((team) => team && !isDraw(team))
      .sort()
      .join('|');
    const key = `${line.publisher}|${line.gameId || `${line.time}|${teams}`}`;
    games.set(key, [...(games.get(key) || []), line]);
  }
  const board: BookieGame[] = [];
  games.forEach((sides) => {
    const first = sides[0];
    const teams = new Set<string>();
    for (const side of sides) {
      for (const team of [side.win, side.lose || '', side.home, side.away]) {
        if (team && !isDraw(team)) teams.add(team);
      }
    }
    const home = first.home || '';
    const away = first.away || [...teams].find((team) => team !== home) || '';
    // One row per side; a side published twice shows its newest line.
    const bySide = new Map<string, BookieLine>();
    for (const side of sides) {
      const previous = bySide.get(side.win);
      if (!previous || side.identifier > previous.identifier) {
        bySide.set(side.win, side);
      }
    }
    const order = (team: string) =>
      team === away ? 0 : team === home ? 1 : isDraw(team) ? 2 : 3;
    board.push({
      publisher: first.publisher,
      sport: first.sport,
      time: Math.min(...sides.map((side) => side.time)),
      home,
      away,
      sides: [...bySide.values()]
        .map((side) => ({
          team: isDraw(side.win) ? 'Draw' : side.win,
          odds: side.odds,
          maximum: side.maximum,
        }))
        .sort((a, b) => order(a.team) - order(b.team)),
    });
  });
  board.sort((a, b) => a.time - b.time);
  return { openLines: open.length, games: board };
}

/** A line's JSON, given up after a few seconds: the card fills without it. */
async function lineJson(name: string, identifier: string): Promise<unknown> {
  const controller =
    typeof AbortController === 'undefined' ? null : new AbortController();
  const timer = controller ? setTimeout(() => controller.abort(), 8000) : null;
  try {
    const response = await fetch(
      `/arbitrary/JSON/${encodeURIComponent(name)}/${encodeURIComponent(identifier)}`,
      controller ? { signal: controller.signal } : undefined
    );
    return response.ok ? await response.json() : null;
  } catch {
    return null;
  } finally {
    if (timer) clearTimeout(timer);
  }
}

/**
 * The newest lines, enough to hold every open one: up to 59 were open at once
 * in the weeks before 2026-12-23.
 */
const LINES_READ = 80;
const PARALLEL = 6;
const DAY_MS = 86_400_000;

export function loadBookieBoard(app: BookieApp): Promise<BookieBoard> {
  return cached(`bookie:${app}`, async () => {
    const now = Date.now();
    const [rows, closeRows] = await Promise.all([
      searchCore({
        service: 'JSON',
        identifier: 'bookie-line-',
        prefix: 'true',
        mode: 'ALL',
        reverse: 'true',
        limit: String(LINES_READ),
        // Lines go up at most two days before kick-off.
        after: String(now - 3 * DAY_MS),
      }),
      searchCore({
        service: 'CHAIN_COMMENT',
        identifier: 'bookie-close-',
        prefix: 'true',
        mode: 'ALL',
        limit: '0',
        after: String(now - 7 * DAY_MS),
      }).catch(() => [] as SearchRow[]),
    ]);
    const wanted = rows.filter(
      (row) => row.name && row.identifier?.startsWith('bookie-line-')
    );
    const lines: BookieLine[] = [];
    for (let start = 0; start < wanted.length; start += PARALLEL) {
      const batch = await Promise.all(
        wanted
          .slice(start, start + PARALLEL)
          .map(async (row) =>
            parseBookieLine(
              row.name!,
              row.identifier!,
              await lineJson(row.name!, row.identifier!)
            )
          )
      );
      for (const line of batch) if (line) lines.push(line);
    }
    // Lines are there but none could be read: that isn't "no lines are open".
    if (wanted.length && !lines.length) {
      throw new Error('No Bookie line could be read');
    }
    return openBookieGames(lines, bookieClosings(closeRows), app, now);
  });
}

/** "+312" or "−395". */
export function americanOdds(odds: number): string {
  const whole = Math.round(odds);
  return whole > 0 ? `+${whole}` : `−${Math.abs(whole)}`;
}

/** "Today 23:30", "Tomorrow 02:40" or "Fri 11 Dec 20:00", in local time. */
export function kickoffLabel(time: number, now = Date.now()): string {
  const date = new Date(time);
  const clock = date.toLocaleTimeString(undefined, {
    hour: '2-digit',
    minute: '2-digit',
  });
  const day = (ms: number) => new Date(ms).toDateString();
  if (day(time) === day(now)) return `Today ${clock}`;
  if (day(time) === day(now + 86_400_000)) return `Tomorrow ${clock}`;
  return `${date.toLocaleDateString(undefined, {
    weekday: 'short',
    day: 'numeric',
    month: 'short',
  })} ${clock}`;
}
