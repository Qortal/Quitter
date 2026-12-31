import { describe, it, expect, vi } from 'vitest';
import {
  act,
  fireEvent,
  render,
  screen,
  waitFor,
  within,
} from '@testing-library/react';
import { ThemeProvider, createTheme } from '@mui/material/styles';

vi.mock('qapp-core', () => ({
  useGlobal: () => ({ auth: { name: 'alice', address: 'ADDR' } }),
}));

const switcher = vi.hoisted(() => ({ mounts: 0 }));

vi.mock('../../components/NameSwitcher', async () => {
  const { useEffect } = await vi.importActual<typeof import('react')>('react');
  return {
    NameSwitcher: ({ variant, open }: { variant?: string; open?: boolean }) => {
      useEffect(() => {
        switcher.mounts += 1;
      }, []);
      return (
        <div
          data-testid="name-switcher"
          data-variant={variant}
          data-side-bar-open={String(open)}
        />
      );
    },
  };
});

import { MobileNavigation } from '../../components/MobileNavigation';
import { hasUnreadNotificationsAtom } from '../../state/global/notifications';
import { createTestStore, jotaiWrapper } from '../../test/jotaiTestHelpers';
import { qortalAvatarUrl } from '../../utils/mentionSearch';
import {
  NEW_POST_DRAFT_KEY,
  resetComposerDrafts,
  saveComposerDraft,
  type ComposerDraft,
} from '../../utils/composerDrafts';

function renderNav(unread = false, routeKey = 'first') {
  const onNavigate = vi.fn();
  const Store = jotaiWrapper(
    createTestStore([[hasUnreadNotificationsAtom, unread]])
  );
  const nav = (key: string) => (
    <MobileNavigation
      onNavigate={onNavigate}
      onTweet={vi.fn()}
      routeKey={key}
    />
  );
  const { rerender } = render(nav(routeKey), {
    wrapper: ({ children }) => (
      <Store>
        <ThemeProvider theme={createTheme()}>{children}</ThemeProvider>
      </Store>
    ),
  });
  return { onNavigate, navigateTo: (key: string) => rerender(nav(key)) };
}

function menuButton() {
  return screen.getByLabelText('Menu', { selector: 'button' });
}

function openSideBar() {
  fireEvent.click(screen.getByLabelText('Menu', { selector: 'button' }));
  return screen.getByRole('presentation');
}

describe('MobileNavigation', () => {
  it('keeps every page in the side bar, with no bar along the bottom', () => {
    renderNav();
    expect(screen.queryByLabelText('Home')).toBeNull();
    const sideBar = openSideBar();
    for (const page of [
      'Home',
      'Profile',
      'Notifications',
      'Discover',
      'Bookmarks',
      'Settings',
    ]) {
      expect(
        within(sideBar).getByRole('button', { name: new RegExp(page) })
      ).toBeInTheDocument();
    }
  });

  it('uses the current account avatar on the Profile button', () => {
    renderNav();
    const sideBar = openSideBar();
    const profile = within(sideBar).getByRole('button', { name: 'Profile' });
    expect(profile.querySelector('img')).toHaveAttribute(
      'src',
      expect.stringContaining(qortalAvatarUrl('alice'))
    );
  });

  it('goes to a page and closes the side bar', async () => {
    const { onNavigate } = renderNav();
    const sideBar = openSideBar();
    fireEvent.click(within(sideBar).getByRole('button', { name: /Discover/ }));
    expect(onNavigate).toHaveBeenCalledWith('search');
    await waitFor(() =>
      expect(
        screen.getByLabelText('Menu', { selector: 'button' })
      ).toHaveAttribute('aria-expanded', 'false')
    );
  });

  it('keeps the side bar built while closed, so the account loads once', async () => {
    switcher.mounts = 0;
    renderNav();
    // Built before the first open, out of sight.
    expect(screen.getByText('Settings')).toBeInTheDocument();
    expect(screen.getByTestId('name-switcher')).toHaveAttribute(
      'data-variant',
      'drawer'
    );

    for (let round = 0; round < 2; round += 1) {
      const sideBar = openSideBar();
      // The account sits in the header, above the rows.
      expect(
        within(sideBar).getByTestId('name-switcher').closest('[data-open]')
      ).toBeNull();
      fireEvent.click(within(sideBar).getByLabelText('Close menu'));
      await waitFor(() =>
        expect(menuButton()).toHaveAttribute('aria-expanded', 'false')
      );
    }
    expect(switcher.mounts).toBe(1);
  });

  it('plays the rows in again on every open', async () => {
    renderNav();
    const rows = screen.getByText('Settings').closest('[data-open]');
    expect(rows).toHaveAttribute('data-open', 'false');
    openSideBar();
    expect(rows).toHaveAttribute('data-open', 'true');
    fireEvent.click(screen.getByLabelText('Close menu'));
    await waitFor(() => expect(rows).toHaveAttribute('data-open', 'false'));
  });

  it('closes the side bar when the page changes under it', async () => {
    const { navigateTo } = renderNav();
    openSideBar();
    expect(menuButton()).toHaveAttribute('aria-expanded', 'true');

    // GO's Back button moves the app underneath.
    navigateTo('second');
    await waitFor(() =>
      expect(menuButton()).toHaveAttribute('aria-expanded', 'false')
    );
    navigateTo('first');
    expect(menuButton()).toHaveAttribute('aria-expanded', 'false');
  });

  it('tells the account switcher when the side bar closes, so its menu does', async () => {
    const { navigateTo } = renderNav();
    const account = screen.getByTestId('name-switcher');
    expect(account).toHaveAttribute('data-side-bar-open', 'false');
    openSideBar();
    expect(account).toHaveAttribute('data-side-bar-open', 'true');

    navigateTo('second');
    await waitFor(() =>
      expect(account).toHaveAttribute('data-side-bar-open', 'false')
    );
  });

  it('shows new notifications on the menu button', () => {
    renderNav(true);
    const menu = screen.getByLabelText('Menu', { selector: 'button' });
    expect(menu).toHaveAttribute('data-torq-notification-bell');
    expect(menu.querySelector('.MuiBadge-dot')).not.toHaveClass(
      'MuiBadge-invisible'
    );
  });

  it('shows a Draft tab on Post while a new post is kept', () => {
    const Store = jotaiWrapper(createTestStore());
    render(
      <Store>
        <ThemeProvider theme={createTheme()}>
          <MobileNavigation
            onNavigate={vi.fn()}
            onTweet={vi.fn()}
            showFloatingButton
          />
        </ThemeProvider>
      </Store>
    );
    // Shown by a phone-width media query, which jsdom doesn't apply, so
    // found by its label rather than as a visible button.
    expect(screen.getByLabelText('Create post')).toBeInTheDocument();

    act(() =>
      saveComposerDraft(NEW_POST_DRAFT_KEY, {
        text: 'Half a post',
        html: 'Half a post',
        afterText: '',
        afterHtml: '',
        detachedEmbeds: [],
        media: [],
        plainLinks: [],
        quotedPost: null,
        quotedPreview: null,
        pollOptions: null,
        pollAnonymous: false,
        pollVoteKey: null,
        pollEndsAt: null,
        pollRules: null,
        pollWeighs: 'votes',
        visibility: 'public',
        showFormatToolbar: false,
      } satisfies ComposerDraft)
    );

    const post = screen.getByLabelText('Create post, your draft is kept');
    expect(within(post).getByText('Draft')).toBeInTheDocument();
    act(() => resetComposerDrafts());
    expect(within(post).queryByText('Draft')).not.toBeInTheDocument();
  });
});
