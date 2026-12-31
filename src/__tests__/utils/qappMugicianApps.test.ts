import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  parseRichQAppLink,
  resetRichQAppCache,
} from '../../utils/qappRichLinks';
import { parseQortalWorldArea } from '../../utils/qappQortalWorld';
import {
  loadCooperateProject,
  parseCooperateProject,
} from '../../utils/qappCooperate';
import { loadQBounty, parseQBounty } from '../../utils/qappQBounty';
import { publishedThing } from '../../utils/chainPublish';

describe('Qortal World links', () => {
  it('reads islands, venues and the lookout wherever the app does', () => {
    expect(
      parseRichQAppLink('qortal://APP/Qortal%20World/island/Fitness%20Club')
    ).toMatchObject({ kind: 'qworld-island', name: 'Fitness Club' });
    expect(
      parseRichQAppLink('qortal://APP/Qortal%20World?island=Mugician')
    ).toMatchObject({ kind: 'qworld-island', name: 'Mugician' });
    expect(
      parseRichQAppLink('qortal://APP/Qortal%20World/#island=Eire')
    ).toMatchObject({ kind: 'qworld-island', name: 'Eire' });
    expect(
      parseRichQAppLink('qortal://APP/Qortal%20World/venue/Market')
    ).toMatchObject({ kind: 'qworld-venue', venue: 'market' });
    expect(
      parseRichQAppLink('qortal://APP/Qortal%20World/lookout')
    ).toMatchObject({ kind: 'qworld-lookout' });
    expect(
      parseRichQAppLink('qortal://APP/Qortal%20World/venue/moon')
    ).toBeNull();
    expect(parseRichQAppLink('qortal://APP/Qortal%20World')).toBeNull();
  });

  it('keeps an island’s landscape, colours and sign', () => {
    expect(
      parseQortalWorldArea({
        biome: 'meadow',
        palette: { c: ['#786a59', 'red', '#6C8CA4'] },
        banner: '',
        sign: { greet: 'Welcome to my island', line: 'Hello' },
        guestbook: true,
      })
    ).toEqual({
      biome: 'meadow',
      palette: ['#786a59', '#6C8CA4'],
      banner: '',
      greet: 'Welcome to my island',
      line: 'Hello',
      guestbook: true,
    });
    // "auto" follows the island's group: no landscape of its own.
    expect(parseQortalWorldArea({ biome: 'auto' })?.biome).toBeNull();
    expect(parseQortalWorldArea([])).toBeNull();
  });
});

describe('Cooperate links', () => {
  it('reads a project from the hash, past Hub’s theme', () => {
    expect(
      parseRichQAppLink(
        'qortal://APP/Cooperate/#/project/Mugician/1781294718896_w0pxrj'
      )
    ).toMatchObject({
      kind: 'cooperate-project',
      author: 'Mugician',
      projectId: '1781294718896_w0pxrj',
    });
    expect(
      parseRichQAppLink(
        'qortal://APP/Cooperate/#/project/curried%20goat/1794314443655_4h7rej?theme=dark&lang=en'
      )
    ).toMatchObject({
      author: 'curried goat',
      projectId: '1794314443655_4h7rej',
    });
    expect(parseRichQAppLink('qortal://APP/Cooperate/#/map')).toBeNull();
    expect(parseRichQAppLink('qortal://APP/Cooperate')).toBeNull();
  });

  it('shows only a public project, as the app does', () => {
    const project = {
      id: 'p1',
      title: 'Become a test participant',
      description: 'Earn 1 QORT',
      category: 'it',
      visibility: 'public',
      status: 'COMPLETED',
      reward: { type: 'QORT', amount: 2 },
      location: { type: 'remote' },
      maxHelpers: 2,
      acceptedHelpers: ['crowetic', 'IronFixXxeR'],
      milestones: [
        { status: 'CONFIRMED' },
        { status: 'CONFIRMED' },
        { status: 'OPEN' },
      ],
      deadline: '',
    };
    expect(parseCooperateProject(project, 'p1')).toMatchObject({
      category: { label: 'IT' },
      status: 'Completed',
      reward: '2 QORT',
      location: 'Remote',
      helpers: 2,
      maxHelpers: 2,
      milestonesDone: 2,
      milestones: 3,
    });
    expect(
      parseCooperateProject(
        {
          ...project,
          reward: { type: 'NON_COIN', description: 'Pat on the back' },
        },
        'p1'
      )?.reward
    ).toBe('Pat on the back');
    expect(parseCooperateProject(project, 'p2')).toBeNull();
    expect(
      parseCooperateProject({ ...project, visibility: 'private' }, 'p1')
    ).toBeNull();
    expect(
      parseCooperateProject({ ...project, status: 'DRAFT' }, 'p1')
    ).toBeNull();
  });
});

describe('QBounty links', () => {
  it('reads the bounty id the app shares, under both of its names', () => {
    expect(parseRichQAppLink('qortal://APP/QBounty/?b=920afa25')).toMatchObject(
      { kind: 'qbounty', bountyId: '920afa25' }
    );
    expect(parseRichQAppLink('qortal://APP/RnG#b=920AFA25')).toMatchObject({
      bountyId: '920afa25',
    });
    expect(parseRichQAppLink('qortal://APP/QBounty')).toBeNull();
    expect(parseRichQAppLink('qortal://APP/QBounty/?b=nothex!')).toBeNull();
  });

  it('reads a bounty and its reward', () => {
    expect(
      parseQBounty(
        'Mugician',
        {
          title: 'iOS Qortal GO App',
          desc: 'Build it',
          reward: 200,
          coin: 'QORT',
          category: 'dev',
          status: 'open',
          deadline: null,
        },
        3
      )
    ).toEqual({
      owner: 'Mugician',
      title: 'iOS Qortal GO App',
      description: 'Build it',
      category: 'Development',
      reward: 200,
      coin: 'QORT',
      status: 'open',
      deadline: '',
      winner: '',
      newcomer: false,
      submissions: 3,
    });
    expect(parseQBounty('x', { title: 'No reward', reward: 0 })).toBeNull();
  });
});

describe('Mugician apps in chain cards', () => {
  it('shows their QDN publishes as their cards', () => {
    expect(publishedThing('JSON', 'Eire', 'qworld_area_v1')).toMatchObject({
      kind: 'rich',
      link: { kind: 'qworld-island', name: 'Eire' },
    });
    expect(
      publishedThing(
        'DOCUMENT',
        'Mugician',
        'coop_project_1781294718896_w0pxrj'
      )
    ).toMatchObject({
      kind: 'rich',
      link: { kind: 'cooperate-project', projectId: '1781294718896_w0pxrj' },
    });
    expect(
      publishedThing('DOCUMENT', 'Mugician', 'qbounty-b-920afa25')
    ).toMatchObject({
      kind: 'rich',
      link: { kind: 'qbounty', bountyId: '920afa25' },
    });
  });
});

describe('loaders', () => {
  const fetchMock = vi.fn();
  const json = (value: unknown) => ({
    ok: true,
    json: async () => value,
    text: async () => JSON.stringify(value),
  });

  beforeEach(() => {
    resetRichQAppCache();
    fetchMock.mockReset();
    vi.stubGlobal('fetch', fetchMock);
  });

  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('takes the first bounty published under an id', async () => {
    fetchMock.mockImplementation(async (url: string) => {
      if (url.includes('identifier=qbounty-b-920afa25')) {
        return json([
          { name: 'Copycat', identifier: 'qbounty-b-920afa25', created: 9 },
          { name: 'Mugician', identifier: 'qbounty-b-920afa25', created: 5 },
        ]);
      }
      if (url.includes('identifier=qbounty-s-920afa25-')) {
        return json([{ name: 'Hunter', identifier: 'qbounty-s-920afa25-x' }]);
      }
      if (url === '/arbitrary/DOCUMENT/Mugician/qbounty-b-920afa25') {
        return json({ title: 'Real', reward: 200, coin: 'QORT' });
      }
      return json({ title: 'Copy', reward: 1 });
    });
    await expect(loadQBounty('920afa25')).resolves.toMatchObject({
      owner: 'Mugician',
      title: 'Real',
      submissions: 1,
    });
  });

  it('finds a project’s cover only when it exists', async () => {
    fetchMock.mockImplementation(async (url: string) => {
      if (url.includes('service=IMAGE')) {
        return json([{ name: 'Mugician', identifier: 'coop_cover_p1' }]);
      }
      return json({
        id: 'p1',
        title: 'Testing attachments',
        visibility: 'public',
        status: 'COMPLETED',
      });
    });
    await expect(loadCooperateProject('Mugician', 'p1')).resolves.toMatchObject(
      {
        title: 'Testing attachments',
        cover: '/arbitrary/IMAGE/Mugician/coop_cover_p1',
      }
    );
  });
});
