import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, fireEvent, render, screen } from '@testing-library/react';
import { ThemeProvider, createTheme } from '@mui/material/styles';
import {
  NEW_REV_NOTICE_MS,
  NewRevNotice,
} from '../../components/revs/NewRevNotice';
import {
  revAnnouncementsAtom,
  revTrayEntriesAtom,
  revViewerAtom,
} from '../../state/global/revs';
import {
  HIDDEN_USERS_STORAGE_KEY,
  hiddenUsersAtom,
} from '../../state/global/settings';
import { createTestStore, jotaiWrapper } from '../../test/jotaiTestHelpers';

const friendEntry = {
  name: 'friend',
  revs: [
    { name: 'friend', identifier: 'f1', created: 1 },
    { name: 'friend', identifier: 'f2', created: 2 },
  ],
  newestAt: 2,
  followed: true,
  own: false,
};

function renderNotice(
  active: boolean,
  announcements = [{ name: 'friend', identifier: 'f2' }],
  belowPosts = false
) {
  const store = createTestStore([
    [revAnnouncementsAtom, announcements],
    [revTrayEntriesAtom, [friendEntry]],
  ]);
  const Wrapper = jotaiWrapper(store);
  const tree = (isActive: boolean) => (
    <Wrapper>
      <ThemeProvider theme={createTheme()}>
        <NewRevNotice active={isActive} belowPosts={belowPosts} />
      </ThemeProvider>
    </Wrapper>
  );
  const view = render(tree(active));
  return {
    store,
    ...view,
    setActive: (next: boolean) => view.rerender(tree(next)),
  };
}

function allCss() {
  return [...document.styleSheets]
    .flatMap((sheet) => {
      try {
        return [...sheet.cssRules].map((rule) => rule.cssText);
      } catch {
        return [];
      }
    })
    .join('\n');
}

describe('NewRevNotice', () => {
  afterEach(() => {
    vi.useRealTimers();
    localStorage.removeItem(HIDDEN_USERS_STORAGE_KEY);
  });

  it('pops up while the top bar is out of view', () => {
    const { store } = renderNotice(true);
    expect(
      screen.getByRole('button', { name: 'New Rev from friend' })
    ).toBeInTheDocument();
    expect(store.get(revAnnouncementsAtom)).toEqual([]);
  });

  it('stays away while the top bar shows the Rev itself', () => {
    const { store } = renderNotice(false);
    expect(screen.queryByTestId('new-rev-notice')).toBeNull();
    expect(store.get(revAnnouncementsAtom)).toEqual([]);
  });

  it('names the first person and counts the rest', () => {
    renderNotice(true, [
      { name: 'friend', identifier: 'f2' },
      { name: 'ann', identifier: 'a1' },
      { name: 'friend', identifier: 'f1' },
    ]);
    expect(
      screen.getByRole('button', { name: 'New Revs from friend and 1 other' })
    ).toBeInTheDocument();
  });

  it('drops the Revs of someone you hide at once', () => {
    const { store } = renderNotice(true, [
      { name: 'ann', identifier: 'a1' },
      { name: 'friend', identifier: 'f2' },
    ]);
    act(() => store.set(hiddenUsersAtom, ['Ann']));
    expect(
      screen.getByRole('button', { name: 'New Rev from friend' })
    ).toBeInTheDocument();

    act(() => store.set(hiddenUsersAtom, ['Ann', 'friend']));
    expect(screen.queryByTestId('new-rev-notice')).toBeNull();
  });

  it('plays the new Rev when tapped', () => {
    const { store } = renderNotice(true);
    fireEvent.click(screen.getByTestId('new-rev-notice'));
    expect(store.get(revViewerAtom)).toMatchObject({
      startName: 'friend',
      startIdentifier: 'f2',
      people: [{ name: 'friend', revs: friendEntry.revs }],
    });
    expect(screen.queryByTestId('new-rev-notice')).toBeNull();
  });

  it('slips away after a few seconds', () => {
    vi.useFakeTimers();
    renderNotice(true);
    expect(screen.getByTestId('new-rev-notice')).toBeInTheDocument();
    act(() => {
      vi.advanceTimersByTime(NEW_REV_NOTICE_MS + 10);
    });
    expect(screen.queryByTestId('new-rev-notice')).toBeNull();
  });

  it('goes away when you scroll back up to the top bar', () => {
    const { setActive } = renderNotice(true);
    expect(screen.getByTestId('new-rev-notice')).toBeInTheDocument();
    setActive(false);
    expect(screen.queryByTestId('new-rev-notice')).toBeNull();
  });

  it('stacks under the new-posts pill, below the side panel', () => {
    renderNotice(true, undefined, true);
    expect(screen.getByTestId('new-rev-notice')).toHaveAttribute(
      'data-below-posts'
    );
    const css = allCss();
    expect(css).toContain('translate(-50%, 48px)');
    expect(css).toContain('z-index: 1100');
  });

  it('grows the viewer out of the first face', () => {
    const { store } = renderNotice(true);
    const pill = screen.getByTestId('new-rev-notice');
    const face = pill.querySelector('.MuiAvatar-root')!;
    vi.spyOn(face, 'getBoundingClientRect').mockReturnValue({
      left: 120,
      top: 18,
      width: 28,
      height: 28,
    } as DOMRect);
    fireEvent.click(pill);
    expect(store.get(revViewerAtom)?.origin).toEqual({ x: 134, y: 32 });
  });

  describe('where motion can play', () => {
    let finish = () => {};

    beforeEach(() => {
      const finished = new Promise<void>((resolve) => {
        finish = resolve;
      });
      Object.defineProperty(HTMLElement.prototype, 'animate', {
        configurable: true,
        writable: true,
        value: vi.fn(() => ({ finished, cancel: vi.fn() })),
      });
    });

    afterEach(() => {
      delete (HTMLElement.prototype as { animate?: unknown }).animate;
    });

    it('opens the Rev at once and slips away before it goes', async () => {
      const { store } = renderNotice(true);
      fireEvent.click(screen.getByTestId('new-rev-notice'));
      expect(store.get(revViewerAtom)?.startIdentifier).toBe('f2');
      expect(screen.getByTestId('new-rev-notice')).toBeInTheDocument();

      await act(async () => finish());
      expect(screen.queryByTestId('new-rev-notice')).toBeNull();
    });

    it('slips away when the top bar comes back', async () => {
      const { setActive } = renderNotice(true);
      setActive(false);
      expect(screen.getByTestId('new-rev-notice')).toBeInTheDocument();
      expect(HTMLElement.prototype.animate).toHaveBeenCalledOnce();

      await act(async () => finish());
      expect(screen.queryByTestId('new-rev-notice')).toBeNull();
    });

    it('slips away when its time is up', async () => {
      vi.useFakeTimers();
      renderNotice(true);
      act(() => {
        vi.advanceTimersByTime(NEW_REV_NOTICE_MS + 10);
      });
      expect(screen.getByTestId('new-rev-notice')).toBeInTheDocument();

      await act(async () => finish());
      expect(screen.queryByTestId('new-rev-notice')).toBeNull();
    });
  });
});
