import { describe, expect, it, vi, beforeEach, afterEach } from 'vitest';
import { act, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { ThemeProvider, createTheme } from '@mui/material/styles';
import { MemoryRouter } from 'react-router-dom';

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

  it('shows a username suggestion menu while searching users', async () => {
    const onUserClick = vi.fn();
    render(
      <MemoryRouter initialEntries={['/search/users']}>
        <ThemeProvider theme={createTheme()}>
          <SearchPage onUserClick={onUserClick} />
        </ThemeProvider>
      </MemoryRouter>
    );

    fireEvent.change(screen.getByPlaceholderText('Search users...'), {
      target: { value: 'Qor' },
    });

    expect(
      await screen.findByRole('listbox', { name: 'Username suggestions' })
    ).toBeInTheDocument();
    const match = await screen.findByRole('option', { selected: true });
    expect(match).toHaveTextContent('Qortal');
    expect(match).not.toHaveTextContent('Justin');
    fireEvent.mouseDown(match);
    expect(onUserClick).toHaveBeenCalledWith('Qortal');
    expect(
      screen.queryByRole('listbox', { name: 'Username suggestions' })
    ).not.toBeInTheDocument();
  });

  it('opens the username menu under the search field', async () => {
    const fieldRect = {
      top: 80,
      bottom: 120,
      left: 420,
      right: 760,
      width: 340,
      height: 40,
      x: 420,
      y: 80,
      toJSON() {
        return {};
      },
    } as DOMRect;
    const headerRect = {
      top: 20,
      bottom: 200,
      left: 280,
      right: 880,
      width: 600,
      height: 180,
      x: 280,
      y: 20,
      toJSON() {
        return {};
      },
    } as DOMRect;
    const emptyRect = {
      top: 0,
      bottom: 0,
      left: 0,
      right: 0,
      width: 0,
      height: 0,
      x: 0,
      y: 0,
      toJSON() {
        return {};
      },
    } as DOMRect;
    const spy = vi
      .spyOn(HTMLElement.prototype, 'getBoundingClientRect')
      .mockImplementation(function (this: HTMLElement) {
        if (this.querySelector('input') && !this.querySelector('[aria-label="Discover"]')) {
          return fieldRect;
        }
        if (this.querySelector('[aria-label="Discover"]')) return headerRect;
        return emptyRect;
      });

    render(
      <MemoryRouter initialEntries={['/search/users']}>
        <ThemeProvider theme={createTheme()}>
          <SearchPage />
        </ThemeProvider>
      </MemoryRouter>
    );

    fireEvent.change(screen.getByPlaceholderText('Search users...'), {
      target: { value: 'Qor' },
    });

    const menu = await screen.findByRole('listbox', { name: 'Username suggestions' });
    expect(menu).toHaveStyle({ top: '124px', left: '420px', width: '340px' });
    spy.mockRestore();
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

  it('clears a hashtag query when switching to users', () => {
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
    fireEvent.click(screen.getByRole('button', { name: 'Users' }));

    expect(screen.getByPlaceholderText('Search users...')).toHaveValue('');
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
