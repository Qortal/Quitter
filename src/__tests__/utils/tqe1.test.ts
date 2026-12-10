import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  buildCard,
  commentsSubject,
  fillTemplate,
  isAllowedImage,
  loadAppManifest,
  loadEmbedCard,
  matchRoute,
  parseAppLink,
  parseManifest,
  peekEmbedCard,
  readField,
  resetTqe1Cache,
  routeResource,
  type Tqe1Route,
} from '../../utils/tqe1';

/** One resource on the test node. */
interface Resource {
  service: string;
  name: string;
  identifier: string;
  size?: number;
  metadata?: { title?: string; description?: string };
  data?: unknown;
}

let resources: Resource[] = [];

// Searches behave like Core's: names match whatever their case, and
// identifiers match from the start (prefix) or anywhere, case ignored.
const request = vi.fn(async (params: Record<string, unknown>) => {
  if (params.action === 'SEARCH_QDN_RESOURCES') {
    const name = String(params.name ?? '').toLowerCase();
    const id = String(params.identifier ?? '').toLowerCase();
    return resources
      .filter((r) => r.service === params.service)
      .filter((r) => !name || r.name.toLowerCase() === name)
      .filter((r) =>
        params.default
          ? r.identifier === 'default'
          : params.prefix
            ? r.identifier.toLowerCase().startsWith(id)
            : r.identifier.toLowerCase().includes(id)
      )
      .slice(0, Number(params.limit))
      .map((r) => ({
        service: r.service,
        name: r.name,
        identifier: r.identifier,
        size: r.size ?? 500,
        ...(params.includeMetadata ? { metadata: r.metadata ?? null } : {}),
      }));
  }
  if (params.action === 'FETCH_QDN_RESOURCE') {
    const found = resources.find(
      (r) =>
        r.service === params.service &&
        r.name === params.name &&
        r.identifier === params.identifier
    );
    if (!found) throw new Error('Resource not found');
    return found.data;
  }
  throw new Error(`Unexpected ${String(params.action)}`);
});

const publish = (resource: Resource) => resources.push(resource);
const publishManifest = (app: string, manifest: unknown) =>
  publish({ service: 'JSON', name: app, identifier: 'tqe1', data: manifest });
const calls = (action: string) =>
  request.mock.calls
    .map(([params]) => params)
    .filter((params) => params.action === action);
const searchedIdentifiers = (service: string) =>
  calls('SEARCH_QDN_RESOURCES')
    .filter((params) => params.service === service)
    .map((params) => params.identifier);

const PNG = 'data:image/png;base64,iVBORw0KGgo=';
const MINUTE = 60_000;
let now = Date.UTC(2026, 11, 9);

/** The spec's own example (docs/torq-standard-embeds.md, section 2). */
const QTUBE_MANIFEST = {
  tqe: 1,
  routes: [
    {
      path: 'video/{name}/{id}',
      resource: {
        service: 'DOCUMENT',
        name: '{name}',
        identifier: ['{id}_metadata', '{id}'],
      },
      card: 'video',
      fields: {
        title: '$.title',
        text: '$.fullDescription',
        image: '$.videoImage',
        kicker: '$.category',
        duration: '$.duration',
      },
      comments: true,
    },
    {
      path: 'channel/{name}',
      card: 'profile',
      fields: { title: '{name}' },
      comments: 'name:{name}',
    },
  ],
};
const VIDEO_LINK = 'qortal://APP/Q-Tube/video/Simon%20James/qtube_vid_abc';
const VIDEO_JSON = {
  title: 'Making a  Q-App\n in a day',
  fullDescription: 'From an empty folder to Hub.',
  videoImage: PNG,
  category: 'Education',
  duration: 125.4,
};

beforeEach(() => {
  resetTqe1Cache();
  resources = [];
  request.mockClear();
  now = Date.UTC(2026, 11, 9);
  vi.spyOn(Date, 'now').mockImplementation(() => now);
  (globalThis as unknown as { qortalRequest: unknown }).qortalRequest = request;
});

afterEach(() => {
  vi.mocked(Date.now).mockRestore();
  delete (globalThis as unknown as { qortalRequest?: unknown }).qortalRequest;
});

describe('links', () => {
  it('reads the app and the decoded path, without query or fragment', () => {
    expect(
      parseAppLink('qortal://APP/Q-Tube/video/Simon%20James/vid_1?t=3#top')
    ).toEqual({
      service: 'APP',
      app: 'Q-Tube',
      segments: ['video', 'Simon James', 'vid_1'],
    });
    expect(parseAppLink('qortal://APP/Qortal%20World')).toEqual({
      service: 'APP',
      app: 'Qortal World',
      segments: [],
    });
    // A broken escape stays as it is.
    expect(parseAppLink('qortal://APP/X/a%zz')?.segments).toEqual(['a%zz']);
  });

  it('reads website links the same way', () => {
    expect(parseAppLink('qortal://website/My%20Blog/post/hello')).toEqual({
      service: 'WEBSITE',
      app: 'My Blog',
      segments: ['post', 'hello'],
    });
  });

  it('ignores links that are not app or website links', () => {
    expect(parseAppLink('qortal://DOCUMENT/Simon/page')).toBeNull();
    expect(parseAppLink('https://example.com/APP/x')).toBeNull();
    expect(parseAppLink(undefined)).toBeNull();
  });
});

describe('manifests', () => {
  it('keeps only well-formed routes', () => {
    const manifest = parseManifest({
      tqe: 1,
      routes: [
        { path: 'a' },
        { nope: 1 },
        null,
        { path: 'b', resource: 'DOCUMENT' },
        { path: 'c', resource: { service: 'DOCUMENT' } },
      ],
    });
    expect(manifest?.routes.map((route) => route.path)).toEqual(['a', 'c']);
  });

  it('reads a manifest sent as text, and refuses anything else', () => {
    expect(parseManifest('{"tqe":1,"routes":[{"path":"x"}]}')).toEqual({
      routes: [{ path: 'x' }],
    });
    expect(parseManifest('not json')).toBeNull();
    expect(parseManifest({ tqe: 2, routes: [] })).toBeNull();
    expect(parseManifest({ tqe: 1 })).toBeNull();
    expect(parseManifest(null)).toBeNull();
  });
});

describe('route matching', () => {
  const route = (path: string, card = 'item'): Tqe1Route => ({ path, card });

  it('matches literal segments and takes one segment per {var}', () => {
    const routes = [route('video/{name}/{id}')];
    expect(matchRoute(routes, ['video', 'Simon James', 'vid_1'])).toEqual({
      route: routes[0],
      vars: { name: 'Simon James', id: 'vid_1' },
    });
    // Literals are compared with their case.
    expect(matchRoute(routes, ['Video', 'Simon James', 'vid_1'])).toBeNull();
    // A {var} takes exactly one segment.
    expect(matchRoute(routes, ['video', 'Simon James'])).toBeNull();
    expect(matchRoute(routes, ['video', 'a', 'b', 'c'])).toBeNull();
  });

  it('gives a last {var*} the rest of the path', () => {
    const routes = [route('file/{name}/{path*}'), route('file/{name}')];
    expect(
      matchRoute(routes, ['file', 'bob', 'docs', 'notes 2026.txt'])?.vars
    ).toEqual({ name: 'bob', path: 'docs/notes 2026.txt' });
    expect(matchRoute(routes, ['file', 'bob', 'a'])?.vars).toEqual({
      name: 'bob',
      path: 'a',
    });
    // {path*} needs one segment or more: the next route is tried.
    expect(matchRoute(routes, ['file', 'bob'])?.route).toBe(routes[1]);
  });

  it('matches decoded links against decoded paths', () => {
    const routes = [route('my%20files/{id}')];
    const link = parseAppLink('qortal://APP/Drive/my%20files/a%2Fb')!;
    expect(matchRoute(routes, link.segments)?.vars).toEqual({ id: 'a/b' });
  });

  it('takes the first route that matches', () => {
    const routes = [
      route('channel/{name}', 'profile'),
      route('{kind}/{name}', 'item'),
    ];
    expect(matchRoute(routes, ['channel', 'ann'])?.route.card).toBe('profile');
    expect(matchRoute(routes, ['playlist', 'ann'])?.route.card).toBe('item');
  });

  it('gives null when nothing matches', () => {
    expect(matchRoute([route('video/{id}')], ['audio', 'x'])).toBeNull();
    expect(matchRoute([], ['video', 'x'])).toBeNull();
  });

  it('keeps a route with a service to that kind of link', () => {
    const routes: Tqe1Route[] = [
      { path: 'post/{id}', service: 'WEBSITE', card: 'article' },
      { path: 'post/{id}', service: 'app', card: 'item' },
      { path: 'video/{id}', card: 'video' },
    ];
    expect(matchRoute(routes, ['post', 'a'], 'WEBSITE')?.route.card).toBe(
      'article'
    );
    expect(matchRoute(routes, ['post', 'a'], 'APP')?.route.card).toBe('item');
    // A route without a service is for both.
    expect(matchRoute(routes, ['video', 'a'], 'WEBSITE')?.route.card).toBe(
      'video'
    );
  });
});

describe('templates', () => {
  it('puts variables back as they are', () => {
    expect(fillTemplate('{id}_metadata', { id: 'qtube_vid_abc' })).toBe(
      'qtube_vid_abc_metadata'
    );
    expect(fillTemplate('name:{name}', { name: 'Simon James' })).toBe(
      'name:Simon James'
    );
    expect(fillTemplate('plain', {})).toBe('plain');
  });

  it('is unusable when a variable is missing', () => {
    expect(fillTemplate('{id}_{part}', { id: 'a' })).toBeNull();
    // Names on every object are not variables.
    expect(fillTemplate('{toString}', {})).toBeNull();
    expect(fillTemplate(42, {})).toBeNull();
  });

  it('lists the identifiers to try in order, without unusable ones', () => {
    const route: Tqe1Route = {
      path: 'v/{name}/{id}',
      resource: {
        service: 'document',
        name: '{name}',
        identifier: ['{id}_metadata', '{gone}', '{id}'],
      },
    };
    expect(routeResource(route, { name: 'Ann', id: 'v1' })).toEqual({
      service: 'DOCUMENT',
      name: 'Ann',
      identifiers: ['v1_metadata', 'v1'],
    });
  });

  it('uses the default identifier, and needs a service and a name', () => {
    const vars = { name: 'Ann' };
    expect(
      routeResource(
        { path: 'x', resource: { service: 'WEBSITE', name: '{name}' } },
        vars
      )
    ).toEqual({ service: 'WEBSITE', name: 'Ann', identifiers: ['default'] });
    expect(
      routeResource(
        { path: 'x', resource: { service: 'WEBSITE', name: '{owner}' } },
        vars
      )
    ).toBeNull();
    expect(routeResource({ path: 'x', resource: { name: 'Ann' } }, vars)).toBe(
      null
    );
    expect(routeResource({ path: 'x' }, vars)).toBeNull();
  });
});

describe('card fields', () => {
  it('reads paths into the JSON, numbers as list positions', () => {
    const json = { videos: [{ title: 'First' }], meta: { kind: 'Clip' } };
    expect(readField('$.videos.0.title', json, {})).toBe('First');
    expect(readField('$.meta.kind', json, {})).toBe('Clip');
    expect(readField('$.meta.missing.deep', json, {})).toBeUndefined();
    expect(readField('$.videos.length', null, {})).toBeUndefined();
    // Only the JSON's own fields.
    expect(readField('$.meta.constructor', json, {})).toBeUndefined();
  });

  it('fills templates from the route variables', () => {
    expect(readField('{name} on {app}', null, { name: 'Ann', app: 'X' })).toBe(
      'Ann on X'
    );
    expect(readField('{gone}', null, {})).toBeUndefined();
    expect(readField(7, { 7: 'x' }, {})).toBeUndefined();
  });

  it('builds a card from paths and templates', () => {
    const route: Tqe1Route = {
      path: 'v/{name}/{id}',
      card: 'video',
      fields: {
        title: '$.videos.0.title',
        text: '{name} shared {id}',
        kicker: '$.meta.kind',
        badge: '$.meta.state',
        duration: '$.meta.seconds',
      },
    };
    const card = buildCard(
      route,
      { name: 'Ann', id: 'v1' },
      {
        json: {
          videos: [{ title: 'First' }],
          meta: { kind: 'Clip', state: 'Live', seconds: '90.4' },
        },
        name: 'Ann',
      }
    );
    expect(card).toEqual({
      kind: 'video',
      title: 'First',
      text: 'Ann shared v1',
      image: null,
      kicker: 'Clip',
      badge: 'Live',
      duration: 90,
      author: 'Ann',
    });
  });

  it('cuts text to its limits and puts it on one line', () => {
    const long = `  Line one\n\n\tline   two ${'word '.repeat(100)}`;
    const card = buildCard(
      {
        path: 'x',
        fields: {
          title: '$.t',
          text: '$.t',
          kicker: '$.t',
          badge: '$.t',
          author: '$.t',
        },
      },
      {},
      { json: { t: long } }
    );
    expect(card.title).toHaveLength(120);
    expect(card.text).toHaveLength(300);
    expect(card.kicker!.length).toBeLessThanOrEqual(40);
    expect(card.badge!.length).toBeLessThanOrEqual(24);
    expect(card.author!.length).toBeLessThanOrEqual(40);
    expect(card.title!.startsWith('Line one line two word word')).toBe(true);
    expect(card.title!.endsWith('…')).toBe(true);
    expect(card.title).not.toMatch(/\s{2}|\n|\t/);
    expect(card.badge).toBe('Line one line two word…');

    const exact = buildCard(
      { path: 'x', fields: { title: '$.t' } },
      {},
      { json: { t: 'a'.repeat(120) } }
    );
    expect(exact.title).toBe('a'.repeat(120));
  });

  it('keeps only text for text and a positive number for the length', () => {
    const card = (json: unknown) =>
      buildCard(
        {
          path: 'x',
          card: 'audio',
          fields: { title: '$.title', duration: '$.duration' },
        },
        {},
        { json }
      );
    expect(card({ title: 42, duration: 0 })).toMatchObject({
      title: null,
      duration: null,
    });
    expect(card({ title: '   ', duration: 'soon' }).duration).toBeNull();
    expect(card({ duration: true }).duration).toBeNull();
    expect(card({ duration: [5] }).duration).toBeNull();
    expect(card({ duration: 3725 }).duration).toBe(3725);
  });

  it('draws an unknown kind as an item', () => {
    expect(buildCard({ path: 'x', card: 'poster' }, {}).kind).toBe('item');
    expect(buildCard({ path: 'x' }, {}).kind).toBe('item');
    expect(buildCard({ path: 'x', card: 'event' }, {}).kind).toBe('event');
  });

  it('falls back to QDN metadata, the thumbnail and the name', () => {
    const route: Tqe1Route = {
      path: 'x',
      fields: { title: '$.missing', image: '$.cover' },
    };
    const card = buildCard(
      route,
      {},
      {
        json: { cover: 'https://example.com/cover.png' },
        metadata: { title: 'From  QDN', description: 'Its\ndescription' },
        thumbnail: 'qortal://THUMBNAIL/Ann/pic_1',
        name: 'Ann',
      }
    );
    expect(card).toMatchObject({
      title: 'From QDN',
      text: 'Its description',
      image: 'qortal://THUMBNAIL/Ann/pic_1',
      author: 'Ann',
    });
  });
});

describe('pictures', () => {
  it.each([
    ['data:image/png;base64,iVBORw0KGgo=', true],
    ['data:image/jpeg;base64,/9j/4AAQSkZJRg==', true],
    ['data:image/webp;base64,UklGRiQAAABXRUJQ', true],
    ['data:image/gif;base64,R0lGODlhAQABAAAAACw=', true],
    ['data:image/svg+xml;base64,PHN2Zz48L3N2Zz4=', false],
    ['data:image/png;base64,iVBOR w0KGgo=', false],
    ['data:text/html;base64,PGh0bWw+', false],
    ['qortal://IMAGE/Simon James/pic_1', true],
    ['qortal://THUMBNAIL/Simon/qortal_avatar', true],
    ['qortal://VIDEO/Simon/clip_1', false],
    ['qortal://IMAGE/Simon', false],
    ['qortal://image/Simon/pic_1', false],
    ['https://example.com/a.png', false],
    ['http://example.com/a.png', false],
    ['/arbitrary/IMAGE/Simon/pic_1', false],
  ])('%s: %s', (value, allowed) => {
    expect(isAllowedImage(value)).toBe(allowed);
  });

  it('refuses values that are not text', () => {
    expect(isAllowedImage(42)).toBe(false);
    expect(isAllowedImage(null)).toBe(false);
    expect(isAllowedImage({ src: PNG })).toBe(false);
  });
});

describe('comment subjects', () => {
  const resource = {
    service: 'DOCUMENT',
    name: 'Simon James',
    identifier: 'qtube_vid_abc_metadata',
  };

  it('uses the resource’s own subject for true', () => {
    expect(commentsSubject({ path: 'x', comments: true }, {}, resource)).toBe(
      'DOCUMENT:simon james\nqtube_vid_abc_metadata'
    );
    expect(commentsSubject({ path: 'x', comments: true }, {}, null)).toBeNull();
  });

  it('puts a template in the Comments standard’s form', () => {
    const vars = { name: ' Simon James ', address: 'QhKg9DU' };
    expect(
      commentsSubject({ path: 'x', comments: 'name:{name}' }, vars, null)
    ).toBe('name:simon james');
    expect(
      commentsSubject(
        { path: 'x', comments: 'app:Q-Mintership:{address}' },
        vars,
        null
      )
    ).toBe('app:q-mintership:QhKg9DU');
    expect(
      commentsSubject({ path: 'x', comments: 'name:{gone}' }, vars, null)
    ).toBeNull();
  });

  it('gives none without comments', () => {
    expect(commentsSubject({ path: 'x' }, {}, resource)).toBeNull();
    expect(
      commentsSubject({ path: 'x', comments: false }, {}, resource)
    ).toBeNull();
  });
});

describe('loading manifests', () => {
  it('searches for the app’s own JSON and keeps it for a day', async () => {
    publishManifest('Q-Tube', QTUBE_MANIFEST);
    const manifest = await loadAppManifest('q-tube');
    expect(manifest?.routes).toHaveLength(2);
    expect(manifest?.name).toBe('Q-Tube');
    expect(calls('SEARCH_QDN_RESOURCES')).toEqual([
      {
        action: 'SEARCH_QDN_RESOURCES',
        service: 'JSON',
        name: 'q-tube',
        identifier: 'tqe1',
        exactMatchNames: true,
        mode: 'ALL',
        limit: 5,
      },
    ]);
    expect(calls('FETCH_QDN_RESOURCE')).toEqual([
      {
        action: 'FETCH_QDN_RESOURCE',
        service: 'JSON',
        name: 'Q-Tube',
        identifier: 'tqe1',
      },
    ]);

    now += 23 * 60 * MINUTE;
    expect(await loadAppManifest('Q-Tube')).toBe(manifest);
    expect(request).toHaveBeenCalledTimes(2);

    now += 2 * 60 * MINUTE;
    await loadAppManifest('Q-Tube');
    expect(request).toHaveBeenCalledTimes(4);
  });

  it('keeps only the app’s own name and the exact identifier', async () => {
    request.mockImplementationOnce(async () => [
      { name: 'Q-Tube-Fan', identifier: 'tqe1', service: 'JSON' },
      { name: 'Q-Tube', identifier: 'tqe1-draft', service: 'JSON' },
      { name: 'Q-Tube', identifier: 'TQE1', service: 'JSON' },
    ]);
    expect(await loadAppManifest('Q-Tube')).toBeNull();
    expect(calls('FETCH_QDN_RESOURCE')).toHaveLength(0);
  });

  it('remembers for a day that an app has none', async () => {
    expect(await loadAppManifest('Q-Pics')).toBeNull();
    publishManifest('Q-Pics', QTUBE_MANIFEST);
    now += 23 * 60 * MINUTE;
    expect(await loadAppManifest('Q-Pics')).toBeNull();
    expect(request).toHaveBeenCalledTimes(1);

    now += 2 * 60 * MINUTE;
    expect(await loadAppManifest('Q-Pics')).not.toBeNull();
  });

  it('remembers a manifest that isn’t one as none', async () => {
    publishManifest('Q-Pics', { tqe: 3, routes: [] });
    expect(await loadAppManifest('Q-Pics')).toBeNull();
    now += 60 * MINUTE;
    expect(await loadAppManifest('Q-Pics')).toBeNull();
    expect(request).toHaveBeenCalledTimes(2);
  });

  it('asks again ten minutes after a network error', async () => {
    publishManifest('Q-Tube', QTUBE_MANIFEST);
    request.mockRejectedValueOnce(new Error('Network down'));
    expect(await loadAppManifest('Q-Tube')).toBeNull();
    now += 9 * MINUTE;
    expect(await loadAppManifest('Q-Tube')).toBeNull();
    expect(request).toHaveBeenCalledTimes(1);

    now += 2 * MINUTE;
    expect(await loadAppManifest('Q-Tube')).not.toBeNull();
  });

  it('treats a node that can’t serve the manifest yet as a network error', async () => {
    publishManifest('Q-Tube', {
      error: 1401,
      message: 'Data unavailable. Please try again later.',
    });
    expect(await loadAppManifest('Q-Tube')).toBeNull();
    resources[0].data = JSON.stringify(QTUBE_MANIFEST);
    now += 11 * MINUTE;
    expect((await loadAppManifest('Q-Tube'))?.routes).toHaveLength(2);
  });

  it('asks once for loads at the same time', async () => {
    publishManifest('Q-Tube', QTUBE_MANIFEST);
    const [a, b] = await Promise.all([
      loadAppManifest('Q-Tube'),
      loadAppManifest('q-tube'),
    ]);
    expect(a).toBe(b);
    expect(calls('SEARCH_QDN_RESOURCES')).toHaveLength(1);
  });
});

describe('loading cards', () => {
  it('builds the card of a link from its manifest and resource', async () => {
    publishManifest('Q-Tube', QTUBE_MANIFEST);
    publish({
      service: 'DOCUMENT',
      name: 'Simon James',
      identifier: 'qtube_vid_abc_metadata',
      data: VIDEO_JSON,
      metadata: { title: 'Not this one' },
    });

    expect(await loadEmbedCard(VIDEO_LINK)).toEqual({
      card: {
        kind: 'video',
        title: 'Making a Q-App in a day',
        text: 'From an empty folder to Hub.',
        image: PNG,
        kicker: 'Education',
        badge: null,
        duration: 125,
        author: 'Simon James',
      },
      appName: 'Q-Tube',
      link: VIDEO_LINK,
      publisher: 'Simon James',
      comments: {
        subject: 'DOCUMENT:simon james\nqtube_vid_abc_metadata',
        subjectPublisher: 'Simon James',
        title: 'Making a Q-App in a day',
      },
    });
    expect(calls('SEARCH_QDN_RESOURCES')[1]).toEqual({
      action: 'SEARCH_QDN_RESOURCES',
      service: 'DOCUMENT',
      name: 'Simon James',
      identifier: 'qtube_vid_abc_metadata',
      prefix: true,
      exactMatchNames: true,
      includeMetadata: true,
      mode: 'ALL',
      limit: 20,
    });
    // It has a picture of its own: no thumbnail is looked for.
    expect(searchedIdentifiers('THUMBNAIL')).toEqual([]);
  });

  it('tries the identifiers in order and takes the first that exists', async () => {
    publishManifest('Q-Tube', QTUBE_MANIFEST);
    publish({
      service: 'DOCUMENT',
      name: 'Simon James',
      identifier: 'qtube_vid_abc',
      data: VIDEO_JSON,
    });
    const embed = await loadEmbedCard(VIDEO_LINK);
    expect(searchedIdentifiers('DOCUMENT')).toEqual([
      'qtube_vid_abc_metadata',
      'qtube_vid_abc',
    ]);
    expect(embed?.comments?.subject).toBe(
      'DOCUMENT:simon james\nqtube_vid_abc'
    );
  });

  it('stops at the first identifier that exists', async () => {
    publishManifest('Q-Tube', QTUBE_MANIFEST);
    for (const identifier of ['qtube_vid_abc_metadata', 'qtube_vid_abc']) {
      publish({
        service: 'DOCUMENT',
        name: 'Simon James',
        identifier,
        data: VIDEO_JSON,
      });
    }
    await loadEmbedCard(VIDEO_LINK);
    expect(searchedIdentifiers('DOCUMENT')).toEqual(['qtube_vid_abc_metadata']);
  });

  it('skips a deleted resource and one that only matches without case', async () => {
    publishManifest('Q-Tube', QTUBE_MANIFEST);
    publish({
      service: 'DOCUMENT',
      name: 'Simon James',
      identifier: 'QTUBE_VID_ABC_METADATA',
      data: { title: 'Other case' },
    });
    publish({
      service: 'DOCUMENT',
      name: 'Simon James',
      identifier: 'qtube_vid_abc_metadata',
      size: 32,
      data: 'D',
    });
    publish({
      service: 'DOCUMENT',
      name: 'Simon James',
      identifier: 'qtube_vid_abc',
      data: { title: 'The video' },
    });
    const embed = await loadEmbedCard(VIDEO_LINK);
    expect(embed?.card.title).toBe('The video');
    expect(calls('FETCH_QDN_RESOURCE').at(-1)?.identifier).toBe(
      'qtube_vid_abc'
    );
  });

  it('reads JSON sent as text', async () => {
    publishManifest('Q-Tube', QTUBE_MANIFEST);
    publish({
      service: 'DOCUMENT',
      name: 'Simon James',
      identifier: 'qtube_vid_abc_metadata',
      data: JSON.stringify(VIDEO_JSON),
    });
    expect((await loadEmbedCard(VIDEO_LINK))?.card.title).toBe(
      'Making a Q-App in a day'
    );
  });

  it('uses QDN metadata and the THUMBNAIL, and fetches nothing it doesn’t read', async () => {
    publishManifest('Q-Pics', {
      tqe: 1,
      routes: [
        {
          path: 'photo/{name}/{id}',
          resource: { service: 'IMAGE', name: '{name}', identifier: '{id}' },
          card: 'image',
        },
      ],
    });
    publish({
      service: 'IMAGE',
      name: 'Simon James',
      identifier: 'pic_1',
      metadata: {
        title: 'Harbour at dusk',
        description: 'Long exposure from the pier.',
      },
    });
    publish({ service: 'THUMBNAIL', name: 'Simon James', identifier: 'pic_1' });

    const embed = await loadEmbedCard(
      'qortal://APP/Q-Pics/photo/simon%20james/pic_1'
    );
    expect(embed?.card).toEqual({
      kind: 'image',
      title: 'Harbour at dusk',
      text: 'Long exposure from the pier.',
      image: 'qortal://THUMBNAIL/Simon%20James/pic_1',
      kicker: null,
      badge: null,
      duration: null,
      author: 'Simon James',
    });
    expect(calls('FETCH_QDN_RESOURCE').map((p) => p.service)).toEqual(['JSON']);
  });

  it('leaves the picture out when the THUMBNAIL is deleted', async () => {
    publishManifest('Q-Pics', {
      tqe: 1,
      routes: [
        {
          path: 'photo/{name}/{id}',
          resource: { service: 'IMAGE', name: '{name}', identifier: '{id}' },
        },
      ],
    });
    publish({
      service: 'IMAGE',
      name: 'Ann',
      identifier: 'pic_1',
      metadata: { title: 'Pier' },
    });
    publish({
      service: 'THUMBNAIL',
      name: 'Ann',
      identifier: 'pic_1',
      size: 32,
    });
    const embed = await loadEmbedCard('qortal://APP/Q-Pics/photo/Ann/pic_1');
    expect(embed?.card.image).toBeNull();
  });

  it('doesn’t read a large resource for its fields', async () => {
    publishManifest('Q-Tube', QTUBE_MANIFEST);
    publish({
      service: 'DOCUMENT',
      name: 'Simon James',
      identifier: 'qtube_vid_abc_metadata',
      size: 5_000_000,
      data: VIDEO_JSON,
      metadata: { title: 'From metadata' },
    });
    const embed = await loadEmbedCard(VIDEO_LINK);
    expect(embed?.card.title).toBe('From metadata');
    expect(calls('FETCH_QDN_RESOURCE')).toHaveLength(1);
  });

  it('gives a route without a resource its comments by name', async () => {
    publishManifest('Q-Tube', QTUBE_MANIFEST);
    const embed = await loadEmbedCard(
      'qortal://APP/Q-Tube/channel/Simon%20James'
    );
    expect(embed).toEqual({
      card: expect.objectContaining({
        kind: 'profile',
        title: 'Simon James',
        author: null,
      }),
      appName: 'Q-Tube',
      link: 'qortal://APP/Q-Tube/channel/Simon%20James',
      publisher: null,
      comments: {
        subject: 'name:simon james',
        subjectPublisher: 'simon james',
        title: 'Simon James',
      },
    });
    expect(calls('SEARCH_QDN_RESOURCES')).toHaveLength(1);
  });

  it('names no publisher for a subject of another kind', async () => {
    publishManifest('Q-Mintership', {
      tqe: 1,
      routes: [
        {
          path: 'board/{address}',
          fields: { title: 'Board of {address}' },
          comments: 'app:q-mintership:{address}',
        },
      ],
    });
    const embed = await loadEmbedCard(
      'qortal://APP/Q-Mintership/board/QhKg9DU'
    );
    expect(embed?.comments).toEqual({
      subject: 'app:q-mintership:QhKg9DU',
      subjectPublisher: null,
      title: 'Board of QhKg9DU',
    });
  });

  it('gives null when anything is missing', async () => {
    // No manifest.
    expect(await loadEmbedCard(VIDEO_LINK)).toBeNull();
    resetTqe1Cache();
    publishManifest('Q-Tube', QTUBE_MANIFEST);
    // No route.
    expect(
      await loadEmbedCard('qortal://APP/Q-Tube/playlist/Simon/p1')
    ).toBeNull();
    // No resource.
    expect(await loadEmbedCard(VIDEO_LINK)).toBeNull();
    // Nothing to title it.
    publish({
      service: 'DOCUMENT',
      name: 'Simon James',
      identifier: 'qtube_vid_abc_metadata',
      data: { fullDescription: 'Untitled' },
    });
    resetTqe1Cache();
    expect(await loadEmbedCard(VIDEO_LINK)).toBeNull();
  });

  it('leaves links to the app itself, and other links, alone', async () => {
    publishManifest('Q-Tube', {
      tqe: 1,
      routes: [{ path: '', fields: { title: 'Home' } }],
    });
    expect(await loadEmbedCard('qortal://APP/Q-Tube')).toBeNull();
    expect(await loadEmbedCard('qortal://APP/Q-Tube/?tab=new')).toBeNull();
    expect(await loadEmbedCard('qortal://WEBSITE/Q-Tube')).toBeNull();
    expect(await loadEmbedCard('qortal://DOCUMENT/Q-Tube/video')).toBeNull();
    expect(request).not.toHaveBeenCalled();
  });

  it('gives a website link a card from the same manifest', async () => {
    publishManifest('Q-Tube', {
      tqe: 1,
      routes: [
        { path: 'channel/{name}', service: 'APP', fields: { title: 'App' } },
        { path: 'channel/{name}', fields: { title: '{name} on the web' } },
      ],
    });
    const link = 'qortal://WEBSITE/Q-Tube/channel/Simon%20James';
    const embed = await loadEmbedCard(link);
    expect(embed?.card.title).toBe('Simon James on the web');
    expect(embed?.link).toBe(link);
    expect(embed?.appName).toBe('Q-Tube');
  });

  it('keeps a card for five minutes', async () => {
    publishManifest('Q-Tube', QTUBE_MANIFEST);
    publish({
      service: 'DOCUMENT',
      name: 'Simon James',
      identifier: 'qtube_vid_abc_metadata',
      data: VIDEO_JSON,
    });
    expect(peekEmbedCard(VIDEO_LINK)).toBeUndefined();
    const first = await loadEmbedCard(VIDEO_LINK);
    expect(peekEmbedCard(VIDEO_LINK)).toBe(first);
    const asked = request.mock.calls.length;

    now += 4 * MINUTE;
    expect(await loadEmbedCard(VIDEO_LINK)).toBe(first);
    expect(request).toHaveBeenCalledTimes(asked);

    now += 2 * MINUTE;
    resources[1].data = { ...VIDEO_JSON, title: 'Renamed' };
    const reload = loadEmbedCard(VIDEO_LINK);
    // The last card shows while the new one loads.
    expect(peekEmbedCard(VIDEO_LINK)).toBe(first);
    expect((await reload)?.card.title).toBe('Renamed');
    // The manifest is kept for a day: only the resource is asked for.
    expect(searchedIdentifiers('JSON')).toHaveLength(1);
  });

  it('remembers a link without a card, and forgets failures', async () => {
    publishManifest('Q-Tube', QTUBE_MANIFEST);
    expect(
      await loadEmbedCard('qortal://APP/Q-Tube/playlist/Simon/p1')
    ).toBeNull();
    expect(peekEmbedCard('qortal://APP/Q-Tube/playlist/Simon/p1')).toBeNull();

    publish({
      service: 'DOCUMENT',
      name: 'Simon James',
      identifier: 'qtube_vid_abc_metadata',
      data: VIDEO_JSON,
    });
    await loadAppManifest('Q-Tube');
    request.mockRejectedValueOnce(new Error('Network down'));
    expect(await loadEmbedCard(VIDEO_LINK)).toBeNull();
    expect(peekEmbedCard(VIDEO_LINK)).toBeUndefined();
    expect((await loadEmbedCard(VIDEO_LINK))?.card.title).toBe(
      'Making a Q-App in a day'
    );
  });
});
