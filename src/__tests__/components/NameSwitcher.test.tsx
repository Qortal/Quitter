import { describe, it, expect, vi, beforeEach } from 'vitest';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import type { ReactNode } from 'react';
import { ThemeProvider, createTheme } from '@mui/material/styles';
import { MemoryRouter, Route, Routes, useLocation } from 'react-router-dom';

vi.mock('qapp-core', () => ({
  useGlobal: vi.fn(),
  useAuth: vi.fn(),
  showError: vi.fn(),
  showSuccess: vi.fn(),
}));

import { useGlobal, useAuth, showError } from 'qapp-core';
import { NameSwitcher } from '../../components/NameSwitcher';
import { userNamesAtom } from '../../state/global/userNames';
import { recentNamesByAddressAtom } from '../../state/global/profile';
import { resetQortalAvatarPrefetch } from '../../utils/prefetchQortalAvatars';
import { resetMissingAvatars } from '../../utils/missingAvatars';
import { createTestStore, jotaiWrapper } from '../../test/jotaiTestHelpers';

function renderSwitcher(
  names: string[],
  variant: 'panel' | 'settings' | 'drawer' = 'panel',
  fetchNames?: () => Promise<unknown>,
  known = names
) {
  vi.mocked(useGlobal).mockReturnValue({
    auth: {
      address: 'addr',
      name: names[0],
      primaryName: names[0],
    },
    lists: { deleteList: vi.fn() },
  } as any);
  vi.mocked(useAuth).mockReturnValue({
    switchName: vi.fn(),
  } as any);

  vi.stubGlobal(
    'fetch',
    vi.fn(
      fetchNames ??
        (async () => ({
          ok: true,
          json: async () => names.map((name) => ({ name })),
        }))
    )
  );

  const store = createTestStore([[userNamesAtom, known]]);
  const Wrapper = jotaiWrapper(store);

  render(
    <MemoryRouter>
      <Wrapper>
        <ThemeProvider theme={createTheme()}>
          <NameSwitcher variant={variant} />
        </ThemeProvider>
      </Wrapper>
    </MemoryRouter>
  );
  return store;
}

async function offline(): Promise<unknown> {
  throw new Error('offline');
}

function avatarSearches(): string[] {
  return vi
    .mocked(fetch)
    .mock.calls.map(([url]) => String(url))
    .filter((url) => url.includes('/arbitrary/resources/search'));
}

describe('NameSwitcher', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    vi.unstubAllGlobals();
    resetQortalAvatarPrefetch();
    resetMissingAvatars();
  });

  it('loads the current account avatar from the thumbnail first', () => {
    renderSwitcher(['Simon James', 'alice']);

    expect(screen.getByAltText('Simon James avatar')).toHaveAttribute(
      'src',
      expect.stringContaining(
        '/arbitrary/THUMBNAIL/Simon%20James/qortal_avatar'
      )
    );
  });

  it('shows avatars for each name in the selection menu', async () => {
    renderSwitcher(['alice', 'bob']);

    fireEvent.click(screen.getByRole('button', { name: /@alice/i }));

    expect(await screen.findByAltText('bob avatar')).toHaveAttribute(
      'src',
      expect.stringContaining('/arbitrary/THUMBNAIL/bob/qortal_avatar')
    );
    const aliceAvatars = screen.getAllByAltText('alice avatar');
    expect(aliceAvatars.length).toBeGreaterThanOrEqual(2);
    expect(
      aliceAvatars.every((img) =>
        img
          .getAttribute('src')
          ?.includes('/arbitrary/THUMBNAIL/alice/qortal_avatar')
      )
    ).toBe(true);
  });

  it('fetches no avatars ahead until it is about to open, then the first rows only', async () => {
    const names = Array.from({ length: 20 }, (_, i) => `name${i}`);
    renderSwitcher(names);
    await waitFor(() => expect(fetch).toHaveBeenCalled());
    expect(avatarSearches()).toEqual([]);

    const button = screen.getByRole('button', { name: /@name0/i });
    fireEvent.pointerEnter(button);
    fireEvent.focus(button);
    fireEvent.pointerDown(button);

    await waitFor(() => expect(avatarSearches()).toHaveLength(1));
    const asked = new URL(avatarSearches()[0], 'http://node').searchParams;
    expect(asked.getAll('name')).toHaveLength(12);
    expect(asked.getAll('name')[0]).toBe('name0');
  });

  it('ellipsizes long chosen names and points the menu arrow up', () => {
    renderSwitcher(['biohackerscorner.com']);

    const name = screen.getByText('@biohackerscorner.com');
    expect(name).toHaveStyle({
      overflow: 'hidden',
      textOverflow: 'ellipsis',
      whiteSpace: 'nowrap',
    });
    expect(name).toHaveAttribute('title', '@biohackerscorner.com');
    expect(screen.getByTestId('KeyboardArrowUpIcon')).toBeInTheDocument();
  });

  it('fills the settings avatar and points the closed menu arrow down', async () => {
    renderSwitcher(['alice', 'bob'], 'settings');

    const avatar = screen.getByAltText('alice avatar');
    expect(avatar).not.toHaveStyle({ objectFit: 'contain' });
    expect(screen.getByTestId('KeyboardArrowUpIcon')).toHaveStyle({
      transform: 'rotate(180deg)',
    });

    fireEvent.click(screen.getByRole('button', { name: /@alice/i }));
    expect(await screen.findByAltText('bob avatar')).not.toHaveStyle({
      objectFit: 'contain',
    });
  });

  it('searches a long name list from settings', async () => {
    renderSwitcher(
      ['alice', 'bob', 'cara', 'dave', 'erin', 'frank'],
      'settings'
    );

    fireEvent.click(screen.getByRole('button', { name: /@alice/i }));
    const search = await screen.findByLabelText('Search names');
    expect(screen.getByText('@frank')).toBeInTheDocument();

    fireEvent.change(search, { target: { value: 'fra' } });
    expect(screen.getByText('@frank')).toBeInTheDocument();
    expect(screen.queryByText('@bob')).not.toBeInTheDocument();
  });

  it('keeps the names it knows while they refresh, even if that fails', async () => {
    let fail: (error: Error) => void = () => {};
    const store = renderSwitcher(
      ['alice', 'bob'],
      'panel',
      () =>
        new Promise((_resolve, reject) => {
          fail = reject;
        })
    );

    // No "Loading..." flash over names already shown.
    expect(screen.getByText('2 names')).toBeInTheDocument();
    fail(new Error('offline'));

    await waitFor(() => expect(fetch).toHaveBeenCalled());
    await waitFor(() =>
      expect(screen.getByText('2 names')).toBeInTheDocument()
    );
    expect(store.get(userNamesAtom)).toEqual(['alice', 'bob']);
    expect(showError).not.toHaveBeenCalled();
  });

  it('says when the names it shows could not load', async () => {
    renderSwitcher(['alice'], 'panel', offline, []);
    await waitFor(() =>
      expect(showError).toHaveBeenCalledWith(
        "Couldn't load your names. Try again."
      )
    );
  });

  it('loads out of sight in the side bar, with no toast if that fails', async () => {
    renderSwitcher(['alice'], 'drawer', offline, []);
    expect(screen.getByText('Loading...')).toBeInTheDocument();

    await waitFor(() => expect(screen.getByText('Switch name')).toBeVisible());
    expect(showError).not.toHaveBeenCalled();
  });

  it('opens downward from the side bar header, with no edge of its own', () => {
    renderSwitcher(['alice', 'bob'], 'drawer');

    expect(screen.getByTestId('KeyboardArrowUpIcon')).toHaveStyle({
      transform: 'rotate(180deg)',
    });
    const container = screen.getByRole('button', { name: /@alice/i })
      .parentElement as HTMLElement;
    expect(container).toHaveStyle({ flexGrow: '1', minWidth: '0px' });
    expect(container).not.toHaveStyle({ borderTopStyle: 'solid' });
  });
});

/** Signs in as alice; names requests take these answers in turn. */
function signIn(...answers: Array<() => Promise<unknown>>) {
  vi.mocked(useGlobal).mockReturnValue({
    auth: { address: 'addr', name: 'alice', primaryName: 'alice' },
    lists: { deleteList: vi.fn() },
  } as never);
  vi.mocked(useAuth).mockReturnValue({ switchName: vi.fn() } as never);
  vi.stubGlobal(
    'fetch',
    vi.fn(() => (answers.length > 1 ? answers.shift()! : answers[0])())
  );
}

function names(...list: string[]) {
  return async () => ({
    ok: true,
    json: async () => list.map((name) => ({ name })),
  });
}

function inApp(store: ReturnType<typeof createTestStore>) {
  const Wrapper = jotaiWrapper(store);
  return (ui: ReactNode) => (
    <MemoryRouter>
      <Wrapper>
        <ThemeProvider theme={createTheme()}>{ui}</ThemeProvider>
      </Wrapper>
    </MemoryRouter>
  );
}

describe('NameSwitcher beside another switcher', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    vi.unstubAllGlobals();
    resetQortalAvatarPrefetch();
  });

  it('closes its names menu when the side bar holding it closes', async () => {
    signIn(names('alice', 'bob'));
    const tree = inApp(createTestStore([[userNamesAtom, ['alice', 'bob']]]));
    const { rerender } = render(tree(<NameSwitcher variant="drawer" open />));
    fireEvent.click(screen.getByRole('button', { name: /@alice/i }));
    expect(await screen.findByRole('menu')).toBeInTheDocument();

    // Back in GO closes the side bar, which stays built.
    rerender(tree(<NameSwitcher variant="drawer" open={false} />));
    await waitFor(() => expect(screen.queryByRole('menu')).toBeNull());
  });

  it('shares one names request with the other switcher', async () => {
    signIn(names('alice', 'bob'));
    const store = createTestStore([[userNamesAtom, []]]);
    const tree = inApp(store);
    // The panel and the always-built side bar both ask at startup.
    render(
      tree(
        <>
          <NameSwitcher />
          <NameSwitcher variant="drawer" />
        </>
      )
    );
    await waitFor(() =>
      expect(store.get(userNamesAtom)).toEqual(['alice', 'bob'])
    );
    expect(screen.getAllByText('2 names')).toHaveLength(2);
    expect(fetch).toHaveBeenCalledTimes(1);
    expect(fetch).toHaveBeenCalledWith('/names/address/addr');
  });
});

describe('NameSwitcher recent names', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    vi.unstubAllGlobals();
    resetQortalAvatarPrefetch();
    localStorage.clear();
  });

  const owned = ['alice', 'bob', 'cara', 'dave', 'erin', 'frank'];

  function Where() {
    return <span data-testid="where">{useLocation().pathname}</span>;
  }

  function open(recent: string[] = []) {
    signIn(names(...owned));
    const switchName = vi.fn(async () => {});
    vi.mocked(useAuth).mockReturnValue({ switchName } as never);
    const store = createTestStore([
      [userNamesAtom, owned],
      [recentNamesByAddressAtom, { addr: recent }],
    ]);
    const Wrapper = jotaiWrapper(store);
    render(
      <MemoryRouter initialEntries={['/post/someone/abc']}>
        <Wrapper>
          <ThemeProvider theme={createTheme()}>
            <NameSwitcher />
            <Routes>
              <Route path="*" element={<Where />} />
            </Routes>
          </ThemeProvider>
        </Wrapper>
      </MemoryRouter>
    );
    fireEvent.click(screen.getByRole('button', { name: /@alice/i }));
    return { store, switchName };
  }

  const listed = () =>
    screen
      .getAllByRole('menuitem')
      .map((item) => item.textContent?.match(/@([a-z]+)/)?.[1]);

  it('lists the current name, then the ones used last, then the rest', async () => {
    open(['erin', 'gone', 'cara']);
    await screen.findByRole('menu');

    // "gone" is no longer owned, so it drops out.
    expect(listed()).toEqual(['alice', 'erin', 'cara', 'bob', 'dave', 'frank']);
    expect(screen.getByRole('separator')).toBeInTheDocument();
  });

  it('remembers the name it left and the one it chose, and stays on the page', async () => {
    const { store, switchName } = open(['erin']);
    fireEvent.click(await screen.findByText('@frank'));

    await waitFor(() => expect(switchName).toHaveBeenCalledWith('frank'));
    await waitFor(() =>
      expect(store.get(recentNamesByAddressAtom).addr).toEqual([
        'frank',
        'alice',
        'erin',
      ])
    );
    await new Promise((resolve) => setTimeout(resolve, 150));
    expect(screen.getByTestId('where')).toHaveTextContent('/post/someone/abc');
  });
});
