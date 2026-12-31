import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  loadQcvAccount,
  loadQcvPinned,
  loadQcvWork,
  qcvPeriods,
  qcvWorkList,
  qcvWorkOf,
  readQcvPin,
  readQcvSavedCopy,
} from '../../utils/qappQcv';
import {
  parseRichQAppLink,
  resetRichQAppCache,
} from '../../utils/qappRichLinks';

vi.mock('qapp-core', () => ({}));

const ALICE = 'QaXicAAAAAAAAAAAAAAAAAAAAAAAAAAAAA';
const OTHER = 'Qbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbb';

const pin = (extra: Record<string, unknown> = {}) => ({
  schema: 'qcv-pinned-cv-v1',
  address: ALICE,
  about: 'Hello',
  pinnedAt: 1_790_000_000_000,
  updatedAt: 1_790_000_000_001,
  ...extra,
});

const fetched: string[] = [];

/** Answers by the first path the address starts with; the rest is a 404. */
function node(answers: Record<string, unknown>) {
  vi.stubGlobal(
    'fetch',
    vi.fn(async (url: string) => {
      fetched.push(url);
      const key = Object.keys(answers).find((path) => url.startsWith(path));
      const body = key === undefined ? { error: 401 } : answers[key];
      return {
        ok: key !== undefined,
        text: async () => JSON.stringify(body),
        json: async () => body,
      };
    })
  );
}

beforeEach(() => {
  fetched.length = 0;
  resetRichQAppCache();
});

afterEach(() => {
  vi.unstubAllGlobals();
});

describe('QCV links', () => {
  it('reads a CV by name or address, and the pinned page', () => {
    expect(parseRichQAppLink('qortal://APP/QCV/cv/Alice%20B')).toEqual({
      kind: 'qcv-cv',
      url: 'qortal://APP/QCV/cv/Alice%20B',
      who: 'Alice B',
    });
    expect(parseRichQAppLink(`qortal://app/qcv/CV/${ALICE}`)).toMatchObject({
      kind: 'qcv-cv',
      who: ALICE,
    });
    expect(parseRichQAppLink('qortal://APP/QCV/Pinned')).toMatchObject({
      kind: 'qcv-pinned',
    });
  });

  it('leaves the start page and unknown pages to the app card', () => {
    expect(parseRichQAppLink('qortal://APP/QCV')).toBeNull();
    expect(parseRichQAppLink('qortal://APP/QCV/cv')).toBeNull();
    expect(parseRichQAppLink('qortal://APP/QCV/about')).toBeNull();
  });
});

describe('a pinned CV', () => {
  it('reads what someone wrote, without marks that reorder a page', () => {
    expect(
      readQcvPin('alice', pin({ about: ' One\r\n\n\n\nTwo\u202e ' }))
    ).toMatchObject({ name: 'alice', address: ALICE, about: 'One\n\nTwo' });
  });

  it('is not one when removed, of another kind or without an address', () => {
    expect(readQcvPin('alice', pin({ removed: true }))).toBeNull();
    expect(readQcvPin('alice', pin({ schema: 'other' }))).toBeNull();
    expect(readQcvPin('alice', pin({ address: 'nope' }))).toBeNull();
    expect(readQcvPin('alice', 'text')).toBeNull();
  });

  it('reads the saved copy, and does without one', () => {
    const snapshot = { at: 1, made: 7, months: [[24_300, 7]] };
    expect(readQcvPin('alice', pin({ snapshot }))?.saved?.made).toBe(7);
    expect(readQcvPin('alice', pin())).toMatchObject({
      saved: null,
      links: [],
      pictures: [],
    });
  });

  it('keeps links that say where they go', () => {
    const links = readQcvPin(
      'alice',
      pin({
        links: [
          { title: 'My app', url: 'qortal://APP/Alice%20App/page' },
          { title: 'Site', url: 'https://www.example.org/' },
          { title: 'Site again', url: 'https://www.example.org' },
          { title: 'Trick', url: 'https://known.org@other.org/' },
          { title: 'Script', url: 'javascript:alert(1)' },
          { title: 'Turned', url: 'qortal://APP/x%E2%80%AEy' },
          null,
        ],
      })
    )?.links;
    expect(links).toEqual([
      {
        title: 'My app',
        url: 'qortal://APP/Alice%20App/page',
        place: 'APP/Alice App/page',
        name: 'Alice App',
      },
      {
        title: 'Site',
        url: 'https://www.example.org/',
        place: 'example.org',
        name: '',
      },
    ]);
  });

  it('finds its pictures by their place, one each', () => {
    const pictures = readQcvPin(
      'alice b',
      pin({
        pictures: [
          { slot: 3, at: 20, text: 'The  sea' },
          { slot: 1, at: 10 },
          { slot: 1, at: 11 },
          { slot: 2, at: 0 },
          { slot: 9, at: 5 },
        ],
      })
    )?.pictures;
    expect(pictures).toEqual([
      {
        url: '/arbitrary/IMAGE/alice%20b/qcv-picture-1?v=10',
        text: '',
      },
      {
        url: '/arbitrary/IMAGE/alice%20b/qcv-picture-3?v=20',
        text: 'The sea',
      },
    ]);
  });
});

describe('the saved copy', () => {
  it('keeps only what it can read', () => {
    const copy = readQcvSavedCopy({
      at: 1,
      made: -4,
      days: 'many',
      months: [
        [24_301, 2],
        [24_300, 1],
        [9e9, 5],
        [24_302.5, 1],
        'x',
        [24_303],
      ],
      sites: [
        ['app', 'Alice App', 1],
        ['website', '', 1],
        ['app', 5],
      ],
      apps: [
        ['Torq', 3],
        ['constructor', 3],
        ['Unknown', 3],
        ['Q-Tube', 'x'],
      ],
    });
    expect(copy).toMatchObject({
      made: 0,
      days: 0,
      months: [
        [24_300, 1],
        [24_301, 2],
      ],
      work: { sites: [{ kind: 'app', name: 'Alice App' }], total: 4 },
    });
    expect(copy?.work.apps).toHaveLength(1);
    expect(copy?.work.apps[0]).toMatchObject({ on: 'Torq', count: 3 });
    expect(readQcvSavedCopy([])).toBeNull();
    expect(readQcvSavedCopy({ at: 1 })).toBeNull();
  });

  it('counts by month, then by quarter, then by year as the time grows', () => {
    const now = Date.UTC(2026, 11, 30);
    const month = (year: number, index: number) => year * 12 + index;
    const months = qcvPeriods([[month(2026, 0), 5]], now);
    expect(months.unit).toBe('month');
    expect(months.periods).toHaveLength(12);
    expect(months.periods[0]).toEqual({
      start: Date.UTC(2026, 0, 1),
      count: 5,
    });
    const quarters = qcvPeriods(
      [
        [month(2021, 10), 1],
        [month(2021, 11), 2],
      ],
      now
    );
    expect(quarters.unit).toBe('quarter');
    expect(quarters.periods[0]).toEqual({
      start: Date.UTC(2021, 9, 1),
      count: 3,
    });
    expect(qcvPeriods([[month(2010, 5), 1]], now).unit).toBe('year');
  });
});

describe('work on QDN', () => {
  it('tells an app by its identifier, and leaves parts of things out', () => {
    expect(qcvWorkOf('VIDEO', 'qtube_vid_film_ab12')).toBe('Q-Tube');
    expect(qcvWorkOf('DOCUMENT', 'qtube_vid_film_ab12_metadata')).toBe('');
    expect(qcvWorkOf('PLAYLIST', 'qtube_playlist_x_1')).toBe(
      'Q-Tube playlists'
    );
    expect(qcvWorkOf('DOCUMENT', 'MhNiRYdzkaP9dz-kX47dT-a-b')).toBe('Torq');
    expect(qcvWorkOf('DOCUMENT', 'MhNiRYdzkaP9dz-reply-a-b')).toBe('');
    expect(qcvWorkOf('FILE', 'qshare_file_x_1')).toBe('Q-Share');
    expect(qcvWorkOf('FILE_PRIVATE', 'qshare_file_x_1')).toBe('');
    expect(qcvWorkOf('THUMBNAIL', 'qortal_avatar')).toBe('');
  });

  it('counts each publish once and skips deleted ones and tests', () => {
    const file = {
      name: 'alice',
      service: 'FILE',
      identifier: 'qshare_file_x_1',
      size: 900,
      created: 5,
    };
    const list = qcvWorkList([
      file,
      file,
      { ...file, identifier: 'qshare_file_y_2', size: 32 },
      { name: 'alice', service: 'WEBSITE', size: 9, created: 2 },
      { name: 'Alice App', service: 'APP', size: 9, created: 3 },
      { name: 'Alice-TEST', service: 'APP', size: 9, created: 3 },
    ]);
    expect(list.sites).toEqual([
      { kind: 'app', name: 'Alice App' },
      { kind: 'website', name: 'alice' },
    ]);
    expect(list.apps).toHaveLength(1);
    expect(list.total).toBe(3);
  });

  it('leaves out what a bought name published for its last owner', async () => {
    const file = { name: 'bought', service: 'FILE', size: 900 };
    node({
      [`/names/address/${ALICE}`]: [{ name: 'bought' }],
      '/arbitrary/resources/search?mode=ALL&service=FILE&': [
        { ...file, identifier: 'qshare_file_old_1', created: 50 },
        { ...file, identifier: 'qshare_file_new_2', created: 150 },
      ],
      '/arbitrary/resources/search': [],
      '/transactions/search?txType=BUY_NAME': [
        { name: 'bought', timestamp: 100 },
      ],
    });
    expect((await loadQcvWork(ALICE)).total).toBe(1);
  });
});

describe('the slow reads', () => {
  it('go two at a time at most, however many CVs a page shows', async () => {
    let open = 0;
    let most = 0;
    vi.stubGlobal(
      'fetch',
      vi.fn(async (url: string) => {
        const slow = !url.startsWith('/names/');
        if (slow) most = Math.max(most, (open += 1));
        await new Promise((resolve) => setTimeout(resolve, 5));
        if (slow) open -= 1;
        const body = url.startsWith('/names/')
          ? [{ name: 'alice' }]
          : [{ name: 'alice', service: 'APP', size: 9, created: 5 }];
        return { ok: true, json: async () => body };
      })
    );
    const lists = await Promise.all([
      loadQcvWork(ALICE),
      loadQcvWork(OTHER),
      loadQcvWork('Qccccccccccccccccccccccccccccccccc'),
    ]);
    expect(lists.map((list) => list.total)).toEqual([1, 1, 1]);
    expect(most).toBeLessThanOrEqual(2);
  });
});

describe('an account', () => {
  const chain = {
    '/names/alice': { name: 'alice', owner: ALICE },
    [`/addresses/${ALICE}`]: { level: 5, blocksMinted: 1200 },
    [`/groups/member/${ALICE}`]: [{ groupId: 694, isAdmin: true }],
    [`/names/primary/${ALICE}`]: { name: 'alice' },
    '/arbitrary/resources/search': [{ name: 'alice', identifier: 'qcv-cv' }],
  };

  it('takes level, blocks and MINTER from the chain, the words from the pin', async () => {
    node({ ...chain, '/arbitrary/JSON/alice/qcv-cv': pin() });
    expect(await loadQcvAccount('alice')).toMatchObject({
      address: ALICE,
      name: 'alice',
      level: 5,
      blocksMinted: 1200,
      minter: true,
      minterAdmin: true,
      pin: { about: 'Hello' },
    });
  });

  it('never shows the words of the name’s last owner', async () => {
    node({ ...chain, '/arbitrary/JSON/alice/qcv-cv': pin({ address: OTHER }) });
    expect((await loadQcvAccount('alice'))?.pin).toBeNull();
  });

  it('is null for a name nobody has', async () => {
    node({});
    expect(await loadQcvAccount('nobody')).toBeNull();
  });
});

describe('the pinned page', () => {
  it('lists the newest first, without unpinned and passed-on ones', async () => {
    node({
      '/arbitrary/resources/search': ['alice', 'bob', 'carol'].map((name) => ({
        name,
        identifier: 'qcv-cv',
      })),
      '/arbitrary/JSON/alice/qcv-cv': pin(),
      '/arbitrary/JSON/bob/qcv-cv': pin({ address: OTHER, removed: true }),
      '/arbitrary/JSON/carol/qcv-cv': pin({ address: OTHER, pinnedAt: 1 }),
      [`/names/primary/${ALICE}`]: { name: 'alice' },
      [`/names/primary/${OTHER}`]: { name: 'dave' },
    });
    const list = await loadQcvPinned();
    expect(list.pins.map((row) => row.name)).toEqual(['alice']);
    expect(list).toMatchObject({ total: 1, more: false });
  });
});
