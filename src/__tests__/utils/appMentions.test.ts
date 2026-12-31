import { describe, it, expect, vi, afterEach } from 'vitest';
import {
  appLinksAsNames,
  appMentionLink,
  encodeLinkPart,
  widgetPageLink,
  clearAppMentionCache,
  fetchAppMentionSuggestions,
  inlineAppLink,
  inlineAppLinksIn,
  mentionRows,
  parseAppMentionResults,
  rankAppMentions,
} from '../../utils/appMentions';

describe('app mentions', () => {
  afterEach(() => {
    clearAppMentionCache();
    delete (globalThis as { qortalRequest?: unknown }).qortalRequest;
  });

  it('writes a picked app as its link, with spaces encoded', () => {
    expect(appMentionLink({ service: 'APP', name: 'Q-Tube' })).toBe(
      'qortal://APP/Q-Tube'
    );
    expect(appMentionLink({ service: 'WEBSITE', name: 'My Site' })).toBe(
      'qortal://WEBSITE/My%20Site'
    );
    expect(
      appMentionLink({
        service: 'WIDGET',
        name: 'Simon James',
        identifier: 'go-widget-news',
      })
    ).toBe('qortal://APP/Simon%20James?identifier=go-widget-news');
  });

  it('reads only links to an app or website itself as inline apps', () => {
    expect(inlineAppLink('qortal://APP/Q-Tube')).toEqual({
      url: 'qortal://APP/Q-Tube',
      name: 'Q-Tube',
      service: 'APP',
      trail: '',
    });
    expect(inlineAppLink('qortal://WEBSITE/My%20Site.')).toMatchObject({
      name: 'My Site',
      service: 'WEBSITE',
      trail: '.',
    });
    expect(
      inlineAppLink('qortal://APP/Simon%20James?identifier=go-widget-news')
    ).toMatchObject({
      name: 'Simon James',
      service: 'WIDGET',
      identifier: 'go-widget-news',
    });
    expect(inlineAppLink('qortal://WEBSITE/Simon?identifier=other')).toBeNull();
    expect(inlineAppLink('qortal://APP/Q-Share/file/abc')).toBeNull();
    expect(inlineAppLink('qortal://VIDEO/alice/clip')).toBeNull();
    expect(inlineAppLink('https://example.com')).toBeNull();
  });

  it('lists the links in a text that open an app, website or widget itself', () => {
    expect(
      inlineAppLinksIn(
        'qortal://APP/Subscreen and qortal://APP/NewPipe do differ. See ' +
          'qortal://APP/Q-Share/file/abc, qortal://WEBSITE/My%20Site. and ' +
          'qortal://APP/Simon%20James?identifier=go-widget-news or ' +
          'qortal://APP/NewPipe again, https://example.com'
      )
    ).toEqual([
      'qortal://APP/Subscreen',
      'qortal://APP/NewPipe',
      'qortal://WEBSITE/My%20Site',
      'qortal://APP/Simon%20James?identifier=go-widget-news',
    ]);
    expect(inlineAppLinksIn('')).toEqual([]);
  });

  it('shows app links as names in one-line previews', () => {
    expect(appLinksAsNames('try qortal://APP/Q-Tube, it is good')).toBe(
      'try Q-Tube, it is good'
    );
    expect(
      appLinksAsNames('<b>see qortal://WEBSITE/Simon%20James</b> and')
    ).toBe('<b>see Simon James</b> and');
  });

  it('ranks the same name first, then names starting with the query', () => {
    const ranked = rankAppMentions(
      [
        { name: 'My Q-Tube Fan', service: 'WEBSITE', title: 'Fans' },
        { name: 'Q-Tube', service: 'WEBSITE', title: 'Q-Tube' },
        { name: 'Q-Tube', service: 'APP', title: 'Q-Tube' },
        { name: 'Q-Tube Studio', service: 'APP', title: 'Studio' },
        { name: 'Q-Tube', service: 'APP', title: 'Q-Tube' },
      ],
      'q-tube'
    );
    expect(ranked.map((app) => `${app.service}:${app.name}`)).toEqual([
      'APP:Q-Tube',
      'WEBSITE:Q-Tube',
      'APP:Q-Tube Studio',
      'WEBSITE:My Q-Tube Fan',
    ]);
  });

  it('searches Q-Apps and websites by name and keeps their titles', async () => {
    const request = vi.fn(async (params: { service: string }) =>
      params.service === 'APP'
        ? [{ name: 'Q-Tube', metadata: { title: 'Q-Tube Video' } }]
        : [{ name: 'Q-Tube-Site' }]
    );
    (globalThis as { qortalRequest?: unknown }).qortalRequest = request;

    const apps = await fetchAppMentionSuggestions('q-tu');
    expect(apps).toEqual([
      { name: 'Q-Tube', service: 'APP', title: 'Q-Tube Video' },
      { name: 'Q-Tube-Site', service: 'WEBSITE', title: 'Q-Tube-Site' },
    ]);
    const appSearch = request.mock.calls.find(
      ([params]) => params.service === 'APP'
    )?.[0] as Record<string, unknown>;
    // Every APP identifier, so widgets are found with the apps.
    expect(appSearch.default).toBeUndefined();
    expect(request).toHaveBeenCalledWith(
      expect.objectContaining({
        action: 'SEARCH_QDN_RESOURCES',
        service: 'APP',
        name: 'q-tu',
        exactMatchNames: false,
      })
    );
    expect(await fetchAppMentionSuggestions('q')).toEqual([]);
  });

  it('reads a tagged APP resource under its own identifier as a widget', () => {
    expect(
      parseAppMentionResults(
        [
          {
            name: 'Simon James',
            identifier: 'default',
            metadata: { title: 'Hub' },
          },
          {
            name: 'Simon James',
            identifier: 'go-widget-news',
            metadata: { title: 'News', tags: ['GO-Widget'] },
          },
          { name: 'Simon James', identifier: 'old-build', metadata: {} },
        ],
        'APP'
      )
    ).toEqual([
      { name: 'Simon James', service: 'APP', title: 'Hub' },
      {
        name: 'Simon James',
        service: 'WIDGET',
        title: 'News',
        identifier: 'go-widget-news',
      },
    ]);
  });

  it('keeps one row per name, with what else it is published as', () => {
    const rows = mentionRows(
      ['Simon James', 'Simon'],
      [
        { name: 'simon james', service: 'WEBSITE', title: 'Site' },
        { name: 'Simon James', service: 'APP', title: 'App' },
        { name: 'Simonly', service: 'APP', title: 'Simonly' },
      ]
    );
    expect(rows).toEqual([
      {
        name: 'Simon James',
        services: [
          { name: 'Simon James', service: 'APP', title: 'App' },
          { name: 'simon james', service: 'WEBSITE', title: 'Site' },
        ],
      },
      { name: 'Simon', services: [] },
      {
        name: 'Simonly',
        services: [{ name: 'Simonly', service: 'APP', title: 'Simonly' }],
      },
    ]);
  });

  it('encodes names as Hub does, so trailing punctuation stays in the name', () => {
    expect(encodeLinkPart('Publisher!')).toBe('Publisher%21');
    expect(encodeLinkPart('v2.')).toBe('v2%2E');
    expect(encodeLinkPart('v2.0')).toBe('v2.0');
    expect(appMentionLink({ service: 'APP', name: 'Publisher!' })).toBe(
      'qortal://APP/Publisher%21'
    );
    expect(inlineAppLink('qortal://APP/Publisher%21')?.name).toBe('Publisher!');
  });

  it('links a widget’s page in Hub', () => {
    expect(widgetPageLink('Simon James', 'go-widget-news')).toBe(
      'qortal://use-app-page/APP/Simon%20James?identifier=go-widget-news'
    );
  });
});
