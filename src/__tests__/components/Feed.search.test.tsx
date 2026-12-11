import { beforeEach, describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { ThemeProvider, createTheme } from '@mui/material/styles';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import type { LoaderListStatus } from 'qapp-core';
import { Feed } from '../../components/Feed';
import {
  feedFilterPreferencesAtom,
  groupPostTimesAtom,
} from '../../state/global/profile';
import {
  homeTopBarAtom,
  revTopBarAtom,
  revsHiddenAtom,
  trendingEnabledAtom,
} from '../../state/global/settings';
import { createTestStore, jotaiWrapper } from '../../test/jotaiTestHelpers';

const { globalState, lists, follows } = vi.hoisted(() => {
  const identifierOperations = {
    buildSearchPrefix: async (entity: string, parent: string | null) =>
      `${entity}-${parent ?? ''}`,
    hashString: async (value: string) => `hash-${value}`,
  };
  return {
    globalState: {
      identifierOperations,
      auth: { name: 'alice', address: 'Qalice' },
      lists: { addNewResources: () => {} },
    },
    lists: {
      shown: new Map<
        string,
        {
          search: Record<string, unknown>;
          secondaryDataSources?: Array<{ params: Record<string, unknown> }>;
          listItem: (item: unknown, index: number) => React.ReactNode;
        }
      >(),
    },
    follows: { names: [] as string[] },
  };
});

vi.mock('qapp-core', () => ({
  EnumCollisionStrength: { HIGH: 14 },
  useGlobal: () => globalState,
  ResourceListDisplay: (props: {
    listName: string;
    loaderList: (status: LoaderListStatus) => React.ReactNode;
    search: Record<string, unknown>;
    secondaryDataSources?: Array<{ params: Record<string, unknown> }>;
    listItem: (item: unknown, index: number) => React.ReactNode;
  }) => {
    lists.shown.set(props.listName, props);
    return (
      <div data-testid={`list-${props.listName}`}>
        {props.loaderList('NO_RESULTS')}
      </div>
    );
  },
}));

vi.mock('../../hooks/useFollowingListDB', () => {
  const fetchNames = async () => follows.names;
  return { useFollowedNamesDB: () => fetchNames };
});
vi.mock('../../components/NewPostInput', () => ({ NewPostInput: () => null }));
vi.mock('../../components/TrendingBar', () => ({ TrendingBar: () => null }));
vi.mock('../../components/PostWrapper', () => ({
  PostWrapper: ({ post }: { post: { data: { text: string } } }) => (
    <div data-testid="post">{post.data.text}</div>
  ),
}));
vi.mock('../../components/TorqBrandMark', () => ({
  TorqBrandMark: () => <div data-testid="brand" />,
}));

function renderFeed({
  filter = 'all',
  onHashtagClick = vi.fn(),
}: {
  filter?: 'all' | 'following';
  onHashtagClick?: (tag: string) => void;
} = {}) {
  const store = createTestStore([
    [revsHiddenAtom, true],
    [revTopBarAtom, false],
    [homeTopBarAtom, true],
    [trendingEnabledAtom, false],
    [feedFilterPreferencesAtom, { 'Qalice-alice': filter }],
    [groupPostTimesAtom, {}],
  ]);
  const Wrapper = jotaiWrapper(store);
  return render(
    <Wrapper>
      <ThemeProvider theme={createTheme()}>
        <MemoryRouter initialEntries={['/']}>
          <Routes>
            <Route
              path="/"
              element={
                <Feed userName="alice" onHashtagClick={onHashtagClick} />
              }
            />
            <Route path="/search/creators" element={<div>Creators page</div>} />
          </Routes>
        </MemoryRouter>
      </ThemeProvider>
    </Wrapper>
  );
}

async function search(query: string) {
  const input = await screen.findByRole('textbox', { name: 'Search posts' });
  fireEvent.change(input, { target: { value: query } });
  fireEvent.submit(input.closest('form')!);
  return input as HTMLInputElement;
}

describe('Feed search', () => {
  beforeEach(() => {
    lists.shown.clear();
    follows.names = [];
  });

  it('sits in the filter row, before Everything and Following', async () => {
    renderFeed();
    const row = await screen.findByTestId('feed-filter');
    const field = screen.getByRole('search');
    const everything = screen.getByRole('button', { name: 'all posts' });
    expect(row).toContainElement(field);
    expect(
      field.compareDocumentPosition(everything) &
        Node.DOCUMENT_POSITION_FOLLOWING
    ).toBeTruthy();
  });

  it('shows posts with the words in the feed’s place', async () => {
    renderFeed();
    await screen.findByTestId('list-LIST_POSTS_FEED');
    await search('Omid Mouazzen');

    const list = await screen.findByTestId(
      'list-feed-search-all-mouazzen-omid'
    );
    expect(screen.queryByTestId('list-LIST_POSTS_FEED')).toBeNull();
    expect(list).toHaveTextContent('No posts found');
    const shown = lists.shown.get('feed-search-all-mouazzen-omid')!;
    expect(shown.search).toMatchObject({
      service: 'DOCUMENT',
      identifier: 'POST-ROOT',
      description: 'mouazzen',
      mode: 'ALL',
    });
    expect(shown.search).not.toHaveProperty('prefix');
    expect(shown.secondaryDataSources?.[0].params).toMatchObject({
      identifier: 'REPLY-',
      description: 'mouazzen',
    });

    // A hit whose words don't hold every word searched for stays out.
    render(
      <>
        {shown.listItem(
          {
            qortalMetadata: { identifier: 'a' },
            data: { text: 'Omid Mouazzen subbed' },
          },
          0
        )}
        {shown.listItem(
          {
            qortalMetadata: { identifier: 'b' },
            data: { text: 'Mouazzen alone' },
          },
          1
        )}
      </>
    );
    expect(
      screen.getAllByTestId('post').map((post) => post.textContent)
    ).toEqual(['Omid Mouazzen subbed']);
  });

  it('goes back to the feed when the search is cleared', async () => {
    renderFeed();
    await search('mouazzen');
    await screen.findByTestId('list-feed-search-all-mouazzen');

    fireEvent.click(screen.getByRole('button', { name: 'Clear search' }));
    await screen.findByTestId('list-LIST_POSTS_FEED');
    expect(
      (
        screen.getByRole('textbox', {
          name: 'Search posts',
        }) as HTMLInputElement
      ).value
    ).toBe('');
  });

  it('clears with Escape', async () => {
    renderFeed();
    const input = await search('mouazzen');
    await screen.findByTestId('list-feed-search-all-mouazzen');
    fireEvent.keyDown(input, { key: 'Escape' });
    await screen.findByTestId('list-LIST_POSTS_FEED');
  });

  it('searches only the people followed on Following', async () => {
    follows.names = ['bob', 'carol'];
    renderFeed({ filter: 'following' });
    await screen.findByTestId('list-LIST_POSTS_FEED_FOLLOWING_SUB');
    await search('news');

    await screen.findByTestId('list-feed-search-following-news');
    const shown = lists.shown.get('feed-search-following-news')!;
    expect(shown.search).toMatchObject({
      identifier: 'POST-ROOT',
      names: ['bob', 'carol'],
      description: 'news',
    });
    expect(
      screen.getByText('No posts found from people you follow')
    ).toBeTruthy();
  });

  it('opens a hashtag for #tag', async () => {
    const onHashtagClick = vi.fn();
    renderFeed({ onHashtagClick });
    const input = await search('#qortal');
    expect(onHashtagClick).toHaveBeenCalledWith('qortal');
    expect(input.value).toBe('');
    expect(screen.queryByTestId(/list-feed-search/)).toBeNull();
  });

  it('looks for a person for @name', async () => {
    renderFeed();
    await search('@bob');
    await waitFor(() => expect(screen.getByText('Creators page')).toBeTruthy());
  });
});
