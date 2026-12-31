import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  parseRichQAppLink,
  resetRichQAppCache,
} from '../../utils/qappRichLinks';
import {
  americanOdds,
  bookieClosings,
  loadBookieBoard,
  openBookieGames,
  parseBookieLine,
  type BookieLine,
} from '../../utils/qappBookie';

const NOW = 1_796_770_000_000;

function line(
  identifier: string,
  fields: Record<string, unknown>,
  publisher = 'Bookie 1'
): BookieLine {
  const parsed = parseBookieLine(publisher, identifier, [
    {
      time: NOW + 3_600_000,
      odds: 100,
      minimum: 1,
      maximum: 50,
      open: NOW - 3_600_000,
      close: NOW + 3_600_000,
      push: '',
      line: 0,
      ...fields,
    },
  ]);
  if (!parsed) throw new Error('bad line');
  return parsed;
}

describe('Bookie links', () => {
  it('reads both apps, which open on their lines', () => {
    expect(parseRichQAppLink('qortal://APP/Bookie')).toMatchObject({
      kind: 'bookie-lines',
      app: 'Bookie',
    });
    expect(parseRichQAppLink('qortal://APP/Bookie/markets')).toMatchObject({
      kind: 'bookie-lines',
      app: 'Bookie',
    });
    expect(parseRichQAppLink('qortal://APP/Bookie%20Pro')).toMatchObject({
      kind: 'bookie-lines',
      app: 'Bookie Pro',
    });
    // Paths the apps don't route stay plain app links.
    expect(parseRichQAppLink('qortal://APP/Bookie/bets/1')).toBeNull();
    expect(parseRichQAppLink('qortal://APP/Bookie%20Pro/nfl')).toBeNull();
  });
});

describe('Bookie lines', () => {
  it('takes one line per resource, with the fields both apps need', () => {
    expect(
      parseBookieLine('Bookie 1', 'bookie-line-1', [
        {
          time: 5,
          win: 'Memphis Grizzlies',
          lose: 'San Antonio Spurs',
          odds: 312,
          minimum: 1,
          maximum: 30,
          open: 1,
          close: 5,
          sport_title: 'NBA',
          home_team: 'Memphis Grizzlies',
          game_id: 'g1',
          push: '',
        },
      ])
    ).toMatchObject({
      win: 'Memphis Grizzlies',
      odds: 312,
      sport: 'NBA',
      gameId: 'g1',
      proReady: true,
    });
    expect(parseBookieLine('B', 'bookie-line-1', [])).toBeNull();
    expect(
      parseBookieLine('B', 'bookie-line-1', [{ win: 'X' }, { win: 'Y' }])
    ).toBeNull();
    expect(
      parseBookieLine('B', 'bookie-line-1', [{ win: 'X', odds: '100' }])
    ).toBeNull();
  });

  it('reads a line published as part of a set, which is no longer in a list', () => {
    expect(
      parseBookieLine('Bookie 1', 'bookie-line-1797969102995-1', {
        time: 1797997200000,
        win: 'Golden State Warriors',
        push: '',
        line: 0,
        odds: -145,
        minimum: 1,
        maximum: 362,
        open: 1797969060000,
        close: 1797997200000,
        game_id: '579feb8412bfc62b1689f8f81b86796d',
        sport_title: 'NBA',
        home_team: 'Golden State Warriors',
        lose: 'Dallas Mavericks',
      })
    ).toMatchObject({
      win: 'Golden State Warriors',
      lose: 'Dallas Mavericks',
      odds: -145,
      maximum: 362,
      sport: 'NBA',
      proReady: true,
    });
    expect(parseBookieLine('B', 'bookie-line-1-0', null)).toBeNull();
    expect(parseBookieLine('B', 'bookie-line-1-0', 'x')).toBeNull();
  });

  it('closes a whole set early, whichever way the bookmaker closed it', () => {
    const set = (number: number, publisher?: string) => [
      line(`bookie-line-${number}-0`, { win: 'A', lose: 'B' }, publisher),
      line(`bookie-line-${number}-1`, { win: 'B', lose: 'A' }, publisher),
    ];
    const closings = bookieClosings([
      { name: 'Bookie 1', identifier: 'bookie-close-21', created: NOW - 5 },
      { name: 'Bookie 1', identifier: 'bookie-close-22-0', created: NOW - 5 },
    ]);
    const open = (lines: BookieLine[]) =>
      openBookieGames(lines, closings, 'Bookie', NOW).openLines;
    expect(open(set(21))).toBe(0);
    expect(open(set(22))).toBe(0);
    expect(open(set(23))).toBe(2);
    expect(open(set(21, 'Someone else'))).toBe(2);
  });

  it('groups open sides into games, the soonest first', () => {
    const lines = [
      line('bookie-line-11', {
        win: 'Memphis Grizzlies',
        lose: 'San Antonio Spurs',
        odds: 312,
        maximum: 30,
        home_team: 'Memphis Grizzlies',
        game_id: 'nba1',
        sport_title: 'NBA',
        time: NOW + 7_200_000,
      }),
      line('bookie-line-12', {
        win: 'San Antonio Spurs',
        lose: 'Memphis Grizzlies',
        odds: -395,
        maximum: 400,
        home_team: 'Memphis Grizzlies',
        game_id: 'nba1',
        sport_title: 'NBA',
        time: NOW + 7_200_000,
      }),
      line('bookie-line-13', {
        win: 'Villarreal',
        lose: 'Sabah FK',
        home_team: 'Villarreal',
        game_id: 'ucl1',
        odds: -150,
      }),
      line('bookie-line-14', {
        win: 'DRAW',
        home_team: 'Villarreal',
        away_team: 'Sabah FK',
        game_id: 'ucl1',
        odds: 700,
      }),
      line('bookie-line-15', {
        win: 'Sabah FK',
        lose: 'Villarreal',
        home_team: 'Villarreal',
        game_id: 'ucl1',
        odds: 450,
      }),
      // Over, not yet open, and closed early.
      line('bookie-line-16', { win: 'A', lose: 'B', close: NOW - 1 }),
      line('bookie-line-17', { win: 'C', lose: 'D', open: NOW + 1 }),
      line('bookie-line-18', { win: 'E', lose: 'F' }),
    ];
    const closings = bookieClosings([
      { name: 'Bookie 1', identifier: 'bookie-close-18', created: NOW - 5 },
      // Someone else can't close Bookie 1's line.
      { name: 'Mallory', identifier: 'bookie-close-11', created: NOW - 5 },
    ]);
    const board = openBookieGames(lines, closings, 'Bookie', NOW);
    expect(board.openLines).toBe(5);
    expect(board.games).toEqual([
      {
        publisher: 'Bookie 1',
        sport: '',
        time: NOW + 3_600_000,
        home: 'Villarreal',
        away: 'Sabah FK',
        sides: [
          { team: 'Sabah FK', odds: 450, maximum: 50 },
          { team: 'Villarreal', odds: -150, maximum: 50 },
          { team: 'Draw', odds: 700, maximum: 50 },
        ],
      },
      {
        publisher: 'Bookie 1',
        sport: 'NBA',
        time: NOW + 7_200_000,
        home: 'Memphis Grizzlies',
        away: 'San Antonio Spurs',
        sides: [
          { team: 'San Antonio Spurs', odds: -395, maximum: 400 },
          { team: 'Memphis Grizzlies', odds: 312, maximum: 30 },
        ],
      },
    ]);

    // Bookie Pro leaves out a draw, which names no losing side.
    const pro = openBookieGames(lines, closings, 'Bookie Pro', NOW);
    expect(pro.openLines).toBe(4);
    expect(pro.games[0].sides.map((side) => side.team)).toEqual([
      'Sabah FK',
      'Villarreal',
    ]);
  });

  it('writes odds the American way', () => {
    expect(americanOdds(312)).toBe('+312');
    expect(americanOdds(-395)).toBe('−395');
  });
});

describe('loadBookieBoard', () => {
  const fetchMock = vi.fn();

  beforeEach(() => {
    resetRichQAppCache();
    fetchMock.mockReset();
    vi.stubGlobal('fetch', fetchMock);
  });

  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('reads the newest lines and skips any that fail to load', async () => {
    vi.spyOn(Date, 'now').mockReturnValue(NOW);
    const body = (win: string, lose: string, odds: number) => [
      {
        time: NOW + 3_600_000,
        win,
        lose,
        odds,
        minimum: 1,
        maximum: 50,
        open: NOW - 1000,
        close: NOW + 3_600_000,
        game_id: 'g',
        home_team: lose === 'Hawks' ? 'Hawks' : 'Celtics',
        push: '',
      },
    ];
    fetchMock.mockImplementation(async (url: string) => {
      const json = (value: unknown) => ({
        ok: true,
        json: async () => value,
      });
      if (url.includes('service=JSON')) {
        expect(url).toContain('identifier=bookie-line-');
        expect(url).toContain('limit=80');
        return json([
          { name: 'Bookie 1', identifier: 'bookie-line-3' },
          { name: 'Bookie 1', identifier: 'bookie-line-2' },
          { name: 'Bookie 1', identifier: 'bookie-line-1' },
        ]);
      }
      if (url.includes('service=CHAIN_COMMENT')) return json([]);
      if (url.endsWith('/bookie-line-3'))
        return json(body('Celtics', 'Hawks', -200));
      if (url.endsWith('/bookie-line-2'))
        return json(body('Hawks', 'Celtics', 165));
      return { ok: false, json: async () => null };
    });
    const board = await loadBookieBoard('Bookie');
    expect(board.openLines).toBe(2);
    expect(board.games).toHaveLength(1);
    expect(board.games[0].sides.map((side) => side.team)).toEqual([
      'Celtics',
      'Hawks',
    ]);
    vi.restoreAllMocks();
  });

  it('does not call it "no open lines" when none could be read', async () => {
    fetchMock.mockImplementation(async (url: string) => ({
      ok: url.includes('/resources/search'),
      json: async () =>
        url.includes('service=JSON')
          ? [{ name: 'Bookie 1', identifier: 'bookie-line-3' }]
          : [],
    }));
    await expect(loadBookieBoard('Bookie')).rejects.toThrow();

    // With no lines published at all, there are none open.
    resetRichQAppCache();
    fetchMock.mockImplementation(async () => ({
      ok: true,
      json: async () => [],
    }));
    await expect(loadBookieBoard('Bookie')).resolves.toEqual({
      openLines: 0,
      games: [],
    });
  });
});
