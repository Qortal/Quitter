import { afterEach, describe, expect, it, vi } from 'vitest';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { ThemeProvider, createTheme } from '@mui/material/styles';
import { MemoryRouter, useLocation } from 'react-router-dom';
import { resetScrollChrome } from '../../utils/scrollChrome';

vi.mock('qapp-core', () => ({
  useGlobal: vi.fn(() => ({ auth: { name: 'alice' } })),
  ResourceListDisplay: () => null,
  LoaderListStatus: {},
}));

vi.mock('../../hooks/useHashtagTrends', () => ({
  useHashtagTrends: () => ({
    trends: [{ topic: '#News', posts: 8 }],
    isLoading: false,
    error: null,
  }),
}));

import { SearchPage } from '../../components/SearchPage';

const realMatchMedia = window.matchMedia;

function phoneScreen() {
  window.matchMedia = ((query: string) => ({
    matches: query.includes('max-width: 1000px'),
    media: query,
    onchange: null,
    addListener() {},
    removeListener() {},
    addEventListener() {},
    removeEventListener() {},
    dispatchEvent: () => false,
  })) as typeof window.matchMedia;
}

function Search() {
  const { search } = useLocation();
  return <output data-testid="search">{search}</output>;
}

function renderDiscover(path: string) {
  return render(
    <MemoryRouter initialEntries={[path]}>
      <ThemeProvider theme={createTheme()}>
        <SearchPage />
        <Search />
      </ThemeProvider>
    </MemoryRouter>
  );
}

describe('Discover search field', () => {
  afterEach(() => {
    window.matchMedia = realMatchMedia;
    resetScrollChrome();
  });

  it('shows a Search key and clears the search with the × button', async () => {
    const user = userEvent.setup();
    renderDiscover('/search/hashtags?q=News');
    const field = screen.getByPlaceholderText('Search hashtags...');

    expect(field).toHaveAttribute('type', 'search');
    expect(field).toHaveAttribute('enterkeyhint', 'search');
    expect(field).toHaveValue('News');

    await user.click(screen.getByRole('button', { name: 'Clear search' }));

    expect(field).toHaveValue('');
    expect(field).toHaveFocus();
    expect(screen.getByTestId('search')).toHaveTextContent('');
    expect(screen.getByText('Trending')).toBeInTheDocument();
    expect(
      screen.queryByRole('button', { name: 'Clear search' })
    ).not.toBeInTheDocument();
  });

  it('puts the phone keyboard away after searching', async () => {
    phoneScreen();
    const user = userEvent.setup();
    renderDiscover('/search/hashtags');
    const field = screen.getByPlaceholderText('Search hashtags...');

    await user.click(field);
    await user.keyboard('Qortal{Enter}');

    expect(screen.getByTestId('search')).toHaveTextContent('?q=Qortal');
    expect(field).not.toHaveFocus();
  });

  it('keeps the keyboard up after a search on a desktop', async () => {
    const user = userEvent.setup();
    renderDiscover('/search/hashtags');
    const field = screen.getByPlaceholderText('Search hashtags...');

    await user.click(field);
    await user.keyboard('Qortal{Enter}');

    expect(screen.getByTestId('search')).toHaveTextContent('?q=Qortal');
    expect(field).toHaveFocus();
  });
});
