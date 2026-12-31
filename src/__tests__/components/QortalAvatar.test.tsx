import { describe, it, expect, vi, afterEach } from 'vitest';

vi.mock('../../utils/avatarTransparency', () => ({
  knockOutNearBlackFromImage: () => 'data:image/png;base64,seeThrough',
}));
import {
  act,
  cleanup,
  fireEvent,
  render,
  screen,
} from '@testing-library/react';
import { ThemeProvider, createTheme } from '@mui/material/styles';
import {
  QortalAvatar,
  avatarFetchSteps,
  avatarSrcForStep,
} from '../../components/QortalAvatar';
import { qortalAvatarUrl } from '../../utils/mentionSearch';
import {
  loadedAvatarSrc,
  rememberLoadedAvatar,
  resetLoadedAvatars,
} from '../../utils/loadedAvatar';
import {
  isAvatarMissing,
  markAvatarMissing,
  resetMissingAvatars,
} from '../../utils/missingAvatars';

import { fakeIntersectionObserver } from '../../test/fakeIntersectionObserver';
import { IDBFactory } from 'fake-indexeddb';
import { loadStoredAvatars, storedAvatarUrl } from '../../utils/avatarStore';
import {
  AVATAR_STORE,
  resetDeviceCache,
  writeTo,
} from '../../utils/deviceCache';

/** A node whose avatar search knows only these names. */
function nodeWithAvatars(...published: string[]) {
  const fetchMock = vi.fn(async (url: string) => ({
    ok: true,
    json: async () =>
      new URL(url, 'http://node').searchParams
        .getAll('name')
        .filter((name) => published.includes(name))
        .map((name) => ({ name })),
  }));
  vi.stubGlobal('fetch', fetchMock);
  return fetchMock;
}

function renderAvatar(name?: string, src?: string) {
  render(
    <ThemeProvider theme={createTheme()}>
      <QortalAvatar name={name} src={src} alt={name || 'avatar'} />
    </ThemeProvider>
  );
}

describe('QortalAvatar', () => {
  afterEach(() => {
    // Unmount first: the resets below would update avatars still on screen.
    cleanup();
    vi.useRealTimers();
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
    resetLoadedAvatars();
    resetMissingAvatars();
    resetDeviceCache();
  });

  it('reuses an avatar that already loaded in another place', () => {
    rememberLoadedAvatar(
      'alice',
      qortalAvatarUrl('alice', 'THUMBNAIL', { async: false })
    );
    renderAvatar('alice');
    expect(screen.getByAltText('alice')).toHaveAttribute(
      'src',
      qortalAvatarUrl('alice', 'THUMBNAIL', { async: false })
    );
  });

  it('keeps a see-through copy to its own spot, not every avatar of the name', () => {
    const real = qortalAvatarUrl('alice', 'THUMBNAIL', { async: false });
    rememberLoadedAvatar('alice', real);
    render(
      <ThemeProvider theme={createTheme()}>
        <QortalAvatar name="alice" alt="corner" transparentBackground />
      </ThemeProvider>
    );
    const corner = screen.getByAltText('corner');
    // jsdom has no currentSrc: it is the picture the image shows.
    Object.defineProperty(corner, 'currentSrc', {
      get: () => corner.getAttribute('src'),
    });
    fireEvent.load(corner);
    expect(corner).toHaveAttribute('src', 'data:image/png;base64,seeThrough');
    fireEvent.load(corner);

    expect(loadedAvatarSrc('alice')).toBe(real);
    renderAvatar('alice');
    expect(screen.getByAltText('alice')).toHaveAttribute('src', real);
  });

  it('keeps a moving avatar moving where others are made see-through', async () => {
    // Node's own Blob, which IndexedDB (fake-indexeddb) gives back whole.
    const NodeBlob = (
      globalThis as unknown as {
        process: { getBuiltinModule(id: string): { Blob: typeof Blob } };
      }
    ).process.getBuiltinModule('node:buffer').Blob;
    resetDeviceCache();
    vi.stubGlobal('indexedDB', new IDBFactory());
    let urls = 0;
    vi.spyOn(URL, 'createObjectURL').mockImplementation(
      () => `blob:torq/${(urls += 1)}`
    );
    vi.spyOn(URL, 'revokeObjectURL').mockImplementation(() => undefined);
    const copy = (name: string, animated: boolean) => ({
      key: name,
      name,
      blob: new NodeBlob([new Uint8Array(10)]),
      savedAt: Date.now(),
      checkedAt: Date.now(),
      animated,
    });
    await writeTo(AVATAR_STORE, [copy('gif', true), copy('logo', false)]);
    await loadStoredAvatars();

    render(
      <ThemeProvider theme={createTheme()}>
        <QortalAvatar name="gif" alt="gif" transparentBackground />
        <QortalAvatar name="logo" alt="logo" transparentBackground />
      </ThemeProvider>
    );
    const gif = screen.getByAltText('gif');
    const logo = screen.getByAltText('logo');
    fireEvent.load(gif);
    fireEvent.load(logo);

    expect(gif).toHaveAttribute('src', storedAvatarUrl('gif'));
    expect(logo).toHaveAttribute('src', 'data:image/png;base64,seeThrough');
  });

  it('builds a Qortal thumbnail URL from the logged-in name', () => {
    renderAvatar('alice');
    expect(screen.getByAltText('alice')).toHaveAttribute(
      'src',
      qortalAvatarUrl('alice')
    );
  });

  it('does not fetch a placeholder User avatar', () => {
    renderAvatar('User');
    expect(screen.queryByRole('img')).not.toBeInTheDocument();
  });

  it('starts with the thumbnail even when the original image is allowed later', () => {
    render(
      <ThemeProvider theme={createTheme()}>
        <QortalAvatar name="alice" preferOriginal alt="alice" />
      </ThemeProvider>
    );
    expect(screen.getByAltText('alice')).toHaveAttribute(
      'src',
      qortalAvatarUrl('alice')
    );
    expect(avatarFetchSteps(true).map((step) => step.service)).toEqual([
      'THUMBNAIL',
      'THUMBNAIL',
      'IMAGE',
      'IMAGE',
    ]);
  });

  it('retries the same thumbnail without cache-busting after a first-load 404', async () => {
    vi.useFakeTimers();
    nodeWithAvatars('alice');
    renderAvatar('alice');

    fireEvent.error(screen.getByAltText('alice'));

    // The node says it was published: only not here yet.
    await act(async () => {
      await vi.advanceTimersByTimeAsync(120);
    });
    act(() => {
      vi.advanceTimersByTime(350);
    });

    expect(screen.getByAltText('alice')).toHaveAttribute(
      'src',
      qortalAvatarUrl('alice', 'THUMBNAIL', { async: false })
    );
    expect(screen.getByAltText('alice').getAttribute('src')).not.toContain(
      'try='
    );
  });

  it('falls back to the original image only after both thumbnail attempts fail', async () => {
    vi.useFakeTimers();
    nodeWithAvatars('alice');
    render(
      <ThemeProvider theme={createTheme()}>
        <QortalAvatar name="alice" preferOriginal alt="alice" />
      </ThemeProvider>
    );

    fireEvent.error(screen.getByAltText('alice'));
    await act(async () => {
      await vi.advanceTimersByTimeAsync(120);
    });
    act(() => {
      vi.advanceTimersByTime(350);
    });
    fireEvent.error(screen.getByAltText('alice'));
    act(() => {
      vi.advanceTimersByTime(350);
    });

    expect(screen.getByAltText('alice')).toHaveAttribute(
      'src',
      qortalAvatarUrl('alice', 'IMAGE', { async: false })
    );
  });

  it('shows the initial at once for a name that never published an avatar', () => {
    markAvatarMissing('bob');
    render(
      <ThemeProvider theme={createTheme()}>
        <QortalAvatar name="bob" alt="bob">
          B
        </QortalAvatar>
      </ThemeProvider>
    );
    expect(screen.queryByRole('img')).not.toBeInTheDocument();
    expect(screen.getByText('B')).toBeInTheDocument();
  });

  it('goes straight to the original picture when only the thumbnail is missing', () => {
    markAvatarMissing('bob');
    render(
      <ThemeProvider theme={createTheme()}>
        <QortalAvatar name="bob" preferOriginal alt="bob" />
      </ThemeProvider>
    );
    expect(screen.getByAltText('bob')).toHaveAttribute(
      'src',
      qortalAvatarUrl('bob', 'IMAGE', { async: false })
    );
  });

  it('stops at the initial once the node says there is no avatar, asking once for all', async () => {
    vi.useFakeTimers();
    const fetchMock = nodeWithAvatars();
    render(
      <ThemeProvider theme={createTheme()}>
        <QortalAvatar name="bob" alt="bob">
          B
        </QortalAvatar>
        <QortalAvatar name="carol" alt="carol">
          C
        </QortalAvatar>
      </ThemeProvider>
    );

    fireEvent.error(screen.getByAltText('bob'));
    fireEvent.error(screen.getByAltText('carol'));
    await act(async () => {
      await vi.advanceTimersByTimeAsync(120);
    });
    act(() => {
      vi.advanceTimersByTime(1000);
    });

    expect(screen.queryByRole('img')).not.toBeInTheDocument();
    expect(screen.getByText('B')).toBeInTheDocument();
    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(isAvatarMissing('carol')).toBe(true);
  });

  it('keeps an explicit src even for a name with no avatar', () => {
    markAvatarMissing('bob');
    renderAvatar('bob', '/custom.png');
    expect(screen.getByAltText('bob')).toHaveAttribute('src', '/custom.png');
  });

  it('fetches a lazy avatar only once it scrolls into view', () => {
    const observer = fakeIntersectionObserver();
    try {
      const { container } = render(
        <ThemeProvider theme={createTheme()}>
          <QortalAvatar name="alice" alt="alice" lazy>
            A
          </QortalAvatar>
        </ThemeProvider>
      );
      const root = container.querySelector('.MuiAvatar-root')!;
      expect(screen.queryByRole('img')).not.toBeInTheDocument();
      expect(observer.watched(root)).toBe(true);

      observer.report(root, true);
      expect(screen.getByAltText('alice')).toHaveAttribute(
        'src',
        qortalAvatarUrl('alice')
      );
      expect(observer.watched(root)).toBe(false);
    } finally {
      observer.restore();
    }
  });

  it('shows a picture loaded elsewhere at once, even out of view', () => {
    const observer = fakeIntersectionObserver();
    try {
      const real = qortalAvatarUrl('alice', 'THUMBNAIL', { async: false });
      rememberLoadedAvatar('alice', real);
      render(
        <ThemeProvider theme={createTheme()}>
          <QortalAvatar name="alice" alt="alice" lazy />
        </ThemeProvider>
      );
      expect(screen.getByAltText('alice')).toHaveAttribute('src', real);
    } finally {
      observer.restore();
    }
  });

  it('loads a lazy avatar at once where nothing can tell what is in view', async () => {
    render(
      <ThemeProvider theme={createTheme()}>
        <QortalAvatar name="alice" alt="alice" lazy />
      </ThemeProvider>
    );
    expect(await screen.findByAltText('alice')).toHaveAttribute(
      'src',
      qortalAvatarUrl('alice')
    );
  });

  it('still hands its element to a ref', () => {
    let element: HTMLDivElement | null = null;
    render(
      <ThemeProvider theme={createTheme()}>
        <QortalAvatar
          name="alice"
          alt="alice"
          ref={(node: HTMLDivElement | null) => {
            element = node;
          }}
        />
      </ThemeProvider>
    );
    expect(element).toHaveClass('MuiAvatar-root');
  });

  it('builds step URLs without rewriting an explicit src', () => {
    expect(
      avatarSrcForStep('alice', '/custom.png', {
        service: 'IMAGE',
        async: true,
      })
    ).toBe('/custom.png');
  });
});
