import { describe, expect, it, vi, beforeEach, afterEach } from 'vitest';
import { StrictMode } from 'react';
import {
  act,
  fireEvent,
  render,
  screen,
  waitFor,
  within,
} from '@testing-library/react';
import { ThemeProvider, createTheme } from '@mui/material/styles';
import { MemoryRouter, useLocation } from 'react-router-dom';

vi.mock('qapp-core', () => ({
  useGlobal: vi.fn(() => ({ auth: { name: 'alice' } })),
  ResourceListDisplay: () => null,
  LoaderListStatus: {},
}));

vi.mock('../../hooks/useHashtagTrends', () => ({
  useHashtagTrends: () => ({
    trends: [
      { topic: '#News', posts: 8 },
      { topic: '#Qortal', posts: 3 },
    ],
    isLoading: false,
    error: null,
  }),
}));

vi.mock('../../hooks/useCreatorRanks', () => ({
  useCreatorRanks: () => ({
    creators: [
      {
        name: 'alice',
        posts: 5,
        likes: 1,
        follows: 1,
        replies: 0,
        reposts: 0,
      },
      {
        name: 'bob',
        posts: 1,
        likes: 2,
        follows: 9,
        replies: 4,
        reposts: 1,
      },
    ],
    isLoading: false,
    error: null,
  }),
}));

import { SearchPage } from '../../components/SearchPage';

function renderDiscover() {
  return render(
    <MemoryRouter initialEntries={['/search/creators']}>
      <ThemeProvider theme={createTheme()}>
        <SearchPage />
      </ThemeProvider>
    </MemoryRouter>
  );
}

const qortalRequestMock = vi.fn();

describe('Discover', () => {
  beforeEach(() => {
    qortalRequestMock.mockReset();
    qortalRequestMock.mockResolvedValue([{ name: 'Qortal' }, { name: 'Qortal Justin' }]);
    (globalThis as { qortalRequest?: typeof qortalRequestMock }).qortalRequest =
      qortalRequestMock;
  });

  afterEach(() => {
    delete (globalThis as { qortalRequest?: unknown }).qortalRequest;
  });

  it('opens on Most followers and can rank by posts', () => {
    renderDiscover();

    expect(screen.getByRole('heading', { name: 'Discover' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Creators' })).toHaveAttribute(
      'aria-pressed',
      'true'
    );

    const filters = screen.getAllByRole('button', { pressed: true });
    expect(filters.map((button) => button.textContent)).toContain('Most followers');
    expect(
      screen.getByRole('button', { name: 'Most followers' }).compareDocumentPosition(
        screen.getByRole('button', { name: 'Most posts' })
      )
    ).toBe(Node.DOCUMENT_POSITION_FOLLOWING);

    const alice = screen.getByText('alice');
    const bob = screen.getByText('bob');
    expect(bob.compareDocumentPosition(alice)).toBe(
      Node.DOCUMENT_POSITION_FOLLOWING
    );
    expect(
      screen.getByText('9 followers · 1 post · 2 likes · 4 replies · 1 repost')
    ).toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: 'Most posts' }));

    expect(screen.getByText('alice').compareDocumentPosition(screen.getByText('bob'))).toBe(
      Node.DOCUMENT_POSITION_FOLLOWING
    );
  });

  it('finds creators and other people from one search field', async () => {
    qortalRequestMock.mockResolvedValue([
      { name: 'bob' },
      { name: 'Bobby' },
      { name: 'Qortal' },
    ]);
    const onUserClick = vi.fn();
    function Address() {
      const { pathname, search } = useLocation();
      return <output data-testid="address">{pathname + search}</output>;
    }
    render(
      <MemoryRouter initialEntries={['/search/creators']}>
        <ThemeProvider theme={createTheme()}>
          <SearchPage onUserClick={onUserClick} />
          <Address />
        </ThemeProvider>
      </MemoryRouter>
    );

    fireEvent.change(screen.getByPlaceholderText('Search creators...'), {
      target: { value: 'bo' },
    });

    // Creators match at once, with their place in the ranking.
    const creators = screen.getByRole('region', { name: 'Creators' });
    const bob = within(creators).getByRole('button', { name: /bob/ });
    expect(within(bob).getByText('1')).toBeInTheDocument();
    expect(creators).not.toHaveTextContent('alice');
    // Other names come from the name search, without the creators.
    const people = await screen.findByRole('region', { name: 'More people' });
    expect(await within(people).findByText('Bobby')).toBeInTheDocument();
    expect(within(people).queryByText('bob')).not.toBeInTheDocument();
    expect(people).not.toHaveTextContent('Qortal');

    fireEvent.click(within(people).getByText('Bobby'));
    expect(onUserClick).toHaveBeenCalledWith('Bobby');
    // Back from the profile finds the same search.
    expect(screen.getByTestId('address')).toHaveTextContent(
      '/search/creators?q=bo'
    );
  });

  it('says so when no one has that name', async () => {
    qortalRequestMock.mockResolvedValue([]);
    renderDiscover();

    fireEvent.change(screen.getByPlaceholderText('Search creators...'), {
      target: { value: 'zzz' },
    });

    expect(await screen.findByText('No one found')).toBeInTheDocument();
  });

  it('opens the old Users address on Creators, with its search', async () => {
    qortalRequestMock.mockResolvedValue([]);
    render(
      <MemoryRouter initialEntries={['/search/users?q=ali']}>
        <ThemeProvider theme={createTheme()}>
          <SearchPage />
        </ThemeProvider>
      </MemoryRouter>
    );

    expect(screen.getByRole('button', { name: 'Creators' })).toHaveAttribute(
      'aria-pressed',
      'true'
    );
    expect(screen.queryByRole('button', { name: 'Users' })).toBeNull();
    expect(screen.getByPlaceholderText('Search creators...')).toHaveValue(
      'ali'
    );
    expect(screen.getByRole('region', { name: 'Creators' })).toHaveTextContent(
      'alice'
    );
  });

  it('searches the other names for a search that comes in the address', async () => {
    qortalRequestMock.mockResolvedValue([{ name: 'Alina' }]);
    // Development mounts twice: the search must survive that too.
    render(
      <StrictMode>
        <MemoryRouter initialEntries={['/search/creators?q=ali']}>
          <ThemeProvider theme={createTheme()}>
            <SearchPage />
          </ThemeProvider>
        </MemoryRouter>
      </StrictMode>
    );

    expect(
      await screen.findByRole('region', { name: 'More people' })
    ).toHaveTextContent('Alina');
    expect(qortalRequestMock).toHaveBeenCalledWith(
      expect.objectContaining({ action: 'SEARCH_NAMES', query: 'ali' })
    );
  });

  it('collapses a hashtag search to the tag while scrolling down', async () => {
    Object.defineProperty(window, 'scrollY', { configurable: true, value: 0 });
    render(
      <MemoryRouter initialEntries={['/search/hashtags?q=News']}>
        <ThemeProvider theme={createTheme()}>
          <SearchPage />
        </ThemeProvider>
      </MemoryRouter>
    );

    expect(screen.getByRole('heading', { name: 'Discover' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Search' })).toBeInTheDocument();

    Object.defineProperty(window, 'scrollY', { configurable: true, value: 220 });
    fireEvent.scroll(window);
    await act(async () => {
      await new Promise((resolve) => requestAnimationFrame(resolve));
    });

    await waitFor(() => {
      expect(screen.getByRole('heading', { name: '#News' })).toBeInTheDocument();
    });
    expect(document.querySelector('[data-hashtag-compact="true"]')).toBeTruthy();

    Object.defineProperty(window, 'scrollY', { configurable: true, value: 150 });
    fireEvent.scroll(window);
    await act(async () => {
      await new Promise((resolve) => requestAnimationFrame(resolve));
    });
    expect(screen.getByRole('heading', { name: '#News' })).toBeInTheDocument();
  });

  it('clears a hashtag query when switching to creators', () => {
    render(
      <MemoryRouter initialEntries={['/search/hashtags']}>
        <ThemeProvider theme={createTheme()}>
          <SearchPage />
        </ThemeProvider>
      </MemoryRouter>
    );

    fireEvent.change(screen.getByPlaceholderText('Search hashtags...'), {
      target: { value: 'News' },
    });
    fireEvent.click(screen.getByRole('button', { name: 'Creators' }));

    expect(screen.getByPlaceholderText('Search creators...')).toHaveValue('');
  });

  it('suggests the closest hashtags while typing', async () => {
    render(
      <MemoryRouter initialEntries={['/search/hashtags']}>
        <ThemeProvider theme={createTheme()}>
          <SearchPage />
        </ThemeProvider>
      </MemoryRouter>
    );

    fireEvent.change(screen.getByPlaceholderText('Search hashtags...'), {
      target: { value: 'ne' },
    });

    const menu = await screen.findByRole('listbox', { name: 'Hashtag suggestions' });
    expect(menu).toHaveTextContent('#News');
    expect(menu).toHaveTextContent('8 mentions');
    expect(menu).not.toHaveTextContent('#Qortal');

    fireEvent.mouseDown(screen.getByRole('option', { name: /#News/i }));
    expect(screen.getByPlaceholderText('Search hashtags...')).toHaveValue('News');
    expect(
      screen.queryByRole('listbox', { name: 'Hashtag suggestions' })
    ).not.toBeInTheDocument();
  });

  it('lists the most mentioned tags when the query is a hash', async () => {
    render(
      <MemoryRouter initialEntries={['/search/hashtags']}>
        <ThemeProvider theme={createTheme()}>
          <SearchPage />
        </ThemeProvider>
      </MemoryRouter>
    );

    fireEvent.change(screen.getByPlaceholderText('Search hashtags...'), {
      target: { value: '#' },
    });

    const options = await screen.findAllByRole('option');
    expect(options.map((option) => option.textContent)).toEqual([
      expect.stringContaining('#News'),
      expect.stringContaining('#Qortal'),
    ]);
  });

  it('lists popular hashtags when the hashtag field is empty', () => {
    render(
      <MemoryRouter initialEntries={['/search/hashtags']}>
        <ThemeProvider theme={createTheme()}>
          <SearchPage />
        </ThemeProvider>
      </MemoryRouter>
    );

    expect(screen.getByText('Trending')).toBeInTheDocument();
    expect(screen.getByText('#News')).toBeInTheDocument();
    expect(screen.getByText('8 mentions')).toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: /#News/i }));

    expect(screen.getByPlaceholderText('Search hashtags...')).toHaveValue('News');
    expect(screen.queryByText('Trending')).not.toBeInTheDocument();
  });
});
