import { describe, expect, it, vi, beforeEach } from 'vitest';
import { render, waitFor } from '@testing-library/react';
import { ThemeProvider, createTheme } from '@mui/material/styles';
import { MemoryRouter } from 'react-router-dom';
import { useGlobal } from 'qapp-core';
import { ENTITY_POST, ENTITY_REPLY, ENTITY_REPOST, ENTITY_REPLY_PRIVATE, ENTITY_ROOT } from '../../constants/qdn';

const { resourceList, buildSearchPrefix } = vi.hoisted(() => ({
  resourceList: vi.fn(() => null),
  buildSearchPrefix: vi.fn(async (entity: string) => `${entity}-prefix`),
}));

vi.mock('qapp-core', () => ({
  useGlobal: vi.fn(),
  ResourceListDisplay: (props: unknown) => resourceList(props),
}));

import { HashtagSearchResults } from '../../components/search/HashtagSearchResults';

describe('HashtagSearchResults', () => {
  beforeEach(() => {
    resourceList.mockClear();
    buildSearchPrefix.mockClear();
    vi.mocked(useGlobal).mockReturnValue({
      identifierOperations: { buildSearchPrefix },
    } as never);
  });

  it('searches posts, replies, and reposts for the lowercased tag', async () => {
    render(
      <MemoryRouter initialEntries={['/search/hashtags?q=News']}>
        <ThemeProvider theme={createTheme()}>
          <HashtagSearchResults />
        </ThemeProvider>
      </MemoryRouter>
    );

    await waitFor(() => expect(resourceList).toHaveBeenCalled());
    const props = resourceList.mock.calls.at(-1)?.[0] as {
      listName: string;
      search: { description: string; prefix?: boolean; identifier: string };
      entityParams: { entityType: string; parentId: string };
      secondaryDataSources: Array<{
        params: { identifier: string; description: string; prefix?: boolean };
      }>;
    };

    expect(props.listName).toBe('search-hashtag-news');
    expect(props.search.description).toBe(encodeURIComponent('~#news~'));
    expect(props.search.prefix).toBeUndefined();
    expect(props.search.identifier).toBe('');
    expect(props.entityParams).toEqual({
      entityType: ENTITY_POST,
      parentId: ENTITY_ROOT,
    });
    expect(props.secondaryDataSources.map((source) => source.params.identifier)).toEqual([
      `${ENTITY_REPLY}-prefix`,
      `${ENTITY_REPOST}-prefix`,
      `${ENTITY_REPLY_PRIVATE}-prefix`,
    ]);
    expect(
      props.secondaryDataSources.every(
        (source) =>
          source.params.description === encodeURIComponent('~#news~') &&
          source.params.prefix === undefined
      )
    ).toBe(true);
  });
});
