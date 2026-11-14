import { describe, it, expect, vi, afterEach } from 'vitest';
import type { ReactNode } from 'react';
import { act, fireEvent, render, screen, within } from '@testing-library/react';
import { ThemeProvider, createTheme } from '@mui/material/styles';
import { PollComposer } from '../../components/PollComposer';
import { PostPoll } from '../../components/PostPoll';
import { createEmptyPollDraft } from '../../utils/polls';
import { createTestStore, jotaiWrapper } from '../../test/jotaiTestHelpers';
import { NewPostInput } from '../../components/NewPostInput';
import { NewPostModal } from '../../components/NewPostModal';
import { MobileNavigation } from '../../components/MobileNavigation';
import {
  resetPostNavigationSuppress,
  shouldIgnorePostNavigation,
} from '../../utils/textSelection';
import { resetKeyboardPlacement } from '../../utils/pageScroll';
import {
  popReplyComposer,
  pushReplyComposer,
  resetReplyComposerFocus,
} from '../../utils/replyComposerFocus';
import { resetScrollChrome } from '../../utils/scrollChrome';

vi.mock('qapp-core', () => ({
  showError: vi.fn(),
  showSuccess: vi.fn(),
  useGlobal: () => ({ auth: { name: 'alice', address: 'ADDR' } }),
}));

vi.mock('../../hooks/useMediaInfo', () => ({
  useMediaInfo: () => ({ isHEVC: () => false }),
}));

vi.mock('../../hooks/useVideoMetadata', () => ({
  useVideoMetadata: () => ({ videosWithMetadata: [], isLoading: false }),
}));

vi.mock('../../hooks/usePollVotes', () => ({
  usePollVotes: () => ({
    counts: {},
    total: 0,
    myOptionId: null,
    isLoading: false,
    isVoting: false,
    vote: vi.fn(),
  }),
}));

vi.mock('../../components/NameSwitcher', () => ({
  NameSwitcher: () => null,
}));

const theme = createTheme();

function wrap(ui: ReactNode) {
  const Store = jotaiWrapper(createTestStore());
  return render(ui, {
    wrapper: ({ children }) => (
      <Store>
        <ThemeProvider theme={theme}>{children}</ThemeProvider>
      </Store>
    ),
  });
}

async function scrollPage(top: number) {
  Object.defineProperty(window, 'scrollY', { configurable: true, value: top });
  fireEvent.scroll(window);
  await act(async () => {
    await new Promise((resolve) => requestAnimationFrame(resolve));
  });
}

/** The style rules that apply to an element's own classes. */
function cssRulesFor(element: Element, media?: string): CSSStyleRule[] {
  const classes = [...element.classList].map((name) => `.${name}`);
  const own = (rule: CSSRule): rule is CSSStyleRule =>
    rule instanceof CSSStyleRule &&
    classes.some((name) => rule.selectorText.startsWith(name));
  return [...document.styleSheets].flatMap((sheet) =>
    [...sheet.cssRules].flatMap((rule) => {
      if (rule instanceof CSSMediaRule) {
        return media && rule.conditionText === media
          ? [...rule.cssRules].filter(own)
          : [];
      }
      return !media && own(rule) ? [rule] : [];
    })
  );
}

describe('mobile layout for new features', () => {
  afterEach(async () => {
    resetPostNavigationSuppress();
    resetReplyComposerFocus();
    resetKeyboardPlacement();
    await scrollPage(0);
    resetScrollChrome();
  });

  it('keeps poll composer choices and add-choice usable', () => {
    const onChange = vi.fn();
    wrap(<PollComposer options={createEmptyPollDraft()} onChange={onChange} />);

    expect(screen.getByLabelText('Poll option 1')).toBeInTheDocument();
    expect(screen.getByLabelText('Poll option 2')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Add choice' }));
    expect(onChange).toHaveBeenCalled();
  });

  it('wraps long poll choices instead of clipping them', () => {
    wrap(
      <PostPoll
        postId="post-1"
        poll={{
          options: [
            {
              id: 'opt_1',
              text: 'A very long poll choice that should stay readable on a narrow phone screen',
            },
            { id: 'opt_2', text: 'Shorter' },
          ],
        }}
      />
    );

    expect(
      screen.getByText(/A very long poll choice that should stay readable/)
    ).toBeInTheDocument();
    expect(
      screen.getByRole('button', { name: 'Vote for Shorter' })
    ).toBeInTheDocument();
  });

  it('shows the new composer actions used on mobile', () => {
    wrap(<NewPostInput userName="alice" />);

    expect(screen.getByTitle('Add poll')).toBeInTheDocument();
    expect(screen.getByTitle(/Add images/)).toBeInTheDocument();
    expect(screen.getByTitle('Add video')).toBeInTheDocument();
    expect(screen.getByTitle('Add emoji')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Post' })).toBeInTheDocument();
  });

  it('keeps the idle phone composer as a short row beside the avatar', () => {
    wrap(<NewPostInput userName="alice" />);
    const field = screen.getByTestId('new-post-composer');
    const root = field.closest('[data-compact]');

    expect(root).toHaveAttribute('data-compact', 'true');
    expect(field).toHaveAttribute('data-placeholder', "What's happening?");
    expect(field.closest('.torq-composer-field-wrap')).toBeTruthy();
    expect(root?.querySelector('.torq-composer-avatar')).toBeTruthy();

    fireEvent.focus(field);
    expect(root).toHaveAttribute('data-compact', 'false');

    fireEvent.pointerDown(document.body);
    expect(root).toHaveAttribute('data-compact', 'true');
  });

  it('opens the create-post screen with the image, GIF, and video actions showing', () => {
    wrap(
      <NewPostModal
        open
        onClose={() => {}}
        onPost={() => {}}
        userName="alice"
      />
    );
    const field = screen.getByTestId('new-post-composer');

    expect(field.closest('[data-compact]')).toHaveAttribute(
      'data-compact',
      'false'
    );
    expect(field).toHaveFocus();
    expect(screen.getByTitle(/Add images/)).toBeVisible();
    expect(screen.getByLabelText('Add GIF')).toBeVisible();
    expect(screen.getByTitle('Add video')).toBeVisible();
  });

  it('scrolls a long create-post draft inside the dialog', () => {
    wrap(
      <NewPostModal
        open
        onClose={() => {}}
        onPost={() => {}}
        userName="alice"
      />
    );
    const field = screen.getByTestId('new-post-composer');
    expect(field.closest('[data-expanded]')).toHaveAttribute(
      'data-expanded',
      'true'
    );
    const css = [...document.styleSheets]
      .flatMap((sheet) => {
        try {
          return [...sheet.cssRules].map((rule) => rule.cssText);
        } catch {
          return [];
        }
      })
      .join('\n');
    expect(css).toContain('overflow-y: auto');
    expect(css).toContain('min-height: 0');
    expect(css).toContain('max-height: none');
  });

  it('closes the phone composer on a feed tap and leaves the post closed', () => {
    const width = Object.getOwnPropertyDescriptor(window, 'innerWidth');
    Object.defineProperty(window, 'innerWidth', {
      configurable: true,
      value: 390,
    });
    try {
      wrap(<NewPostInput userName="alice" />);
      const field = screen.getByTestId('new-post-composer');
      fireEvent.focus(field);
      field.textContent = 'keep this';
      fireEvent.input(field);

      fireEvent.pointerDown(document.body);

      expect(field.closest('[data-compact]')).toHaveAttribute(
        'data-compact',
        'true'
      );
      expect(field).toHaveTextContent('keep this');
      expect(
        shouldIgnorePostNavigation(
          { detail: 1, clientX: 12, clientY: 12 },
          { x: 12, y: 12 }
        )
      ).toBe(true);
    } finally {
      if (width) Object.defineProperty(window, 'innerWidth', width);
    }
  });

  it('discards the phone draft from the composer close button', () => {
    wrap(<NewPostInput userName="alice" />);
    const field = screen.getByTestId('new-post-composer');
    fireEvent.focus(field);
    field.textContent = 'throw this away';
    fireEvent.input(field);

    fireEvent.click(screen.getByTestId('discard-post'));

    expect(field).toHaveTextContent('');
    expect(field.closest('[data-compact]')).toHaveAttribute(
      'data-compact',
      'true'
    );
  });

  it('marks the ✕ once there is something to discard, for a computer to show it', () => {
    wrap(<NewPostInput userName="alice" />);
    const discard = screen.getByTestId('discard-post');
    const field = screen.getByTestId('new-post-composer');
    expect(discard).toHaveAttribute('data-has-draft', 'false');
    // The rotating ✕ all close buttons share comes from this mark.
    expect(discard).toHaveAttribute('data-close-x', 'plain');

    field.textContent = 'something to discard';
    fireEvent.input(field);
    expect(discard).toHaveAttribute('data-has-draft', 'true');

    fireEvent.click(discard);
    expect(field).toHaveTextContent('');
    expect(discard).toHaveAttribute('data-has-draft', 'false');
  });

  it('keeps a reply composer open so the tools stay available', () => {
    wrap(<NewPostInput userName="alice" isReplying />);
    const composer = screen
      .getByTestId('new-post-composer')
      .closest('[data-compact]');
    expect(composer).toHaveAttribute('data-compact', 'false');
    expect(composer).toHaveAttribute('data-reply', 'true');
    const css = [...document.styleSheets]
      .flatMap((sheet) => {
        try {
          return [...sheet.cssRules].map((rule) => rule.cssText);
        } catch {
          return [];
        }
      })
      .join('\n');
    expect(css).toContain('width: 36px');
    expect(css).toContain('height: 36px');
    expect(css).toContain('min-width: 30px');
    expect(css).toContain('margin: 8px 4px 6px');
  });

  it('parks the menu and post buttons where they rest while reading down', async () => {
    wrap(<MobileNavigation onNavigate={() => {}} onTweet={() => {}} />);
    await scrollPage(500);

    const menu = screen.getByLabelText('Menu', { selector: 'button' });
    expect(menu).toHaveAttribute('data-parked', 'true');
    expect(menu).toHaveStyle({
      opacity: '0',
      visibility: 'hidden',
      pointerEvents: 'none',
      transform: 'translate3d(0, 14px, 0) scale(0.82)',
    });
    expect(screen.getByLabelText('Create post')).toHaveStyle({
      visibility: 'hidden',
      pointerEvents: 'none',
      // Qortal GO's selected look, solid: the theme colour over the card.
      backgroundColor: 'rgb(218, 233, 248)',
    });

    await scrollPage(470);
    expect(menu).toHaveAttribute('data-parked', 'false');
    expect(menu).toHaveStyle({ opacity: '1', visibility: 'visible' });
  });

  it('fills the round buttons solidly, even under a stuck touch hover', () => {
    wrap(<MobileNavigation onNavigate={() => {}} onTweet={() => {}} />);
    const post = screen.getByLabelText('Create post');
    const menu = screen.getByLabelText('Menu', { selector: 'button' });

    const hover = (button: HTMLElement, media?: string) =>
      cssRulesFor(button, media)
        .filter((rule) => rule.selectorText.endsWith(':hover'))
        .map((rule) => rule.style.backgroundColor)
        .filter(Boolean);
    // Beats IconButton's touch reset to transparent, which comes earlier.
    expect(hover(post).pop()).toBe('rgb(218, 233, 248)');
    expect(hover(menu).pop()).toBe('rgb(255, 255, 255)');
    // A mouse still gets a hover tint.
    expect(hover(post, '(hover: hover) and (pointer: fine)')).toContain(
      'rgb(204, 225, 245)'
    );
    expect(
      cssRulesFor(post)
        .map((rule) => rule.cssText)
        .join('\n')
    ).not.toContain('backdrop-filter');
  });

  it('puts the post back button in the compose slot above the menu', () => {
    const onBack = vi.fn();
    wrap(
      <MobileNavigation
        showFloatingButton={false}
        showBackButton
        onBack={onBack}
        onNavigate={() => {}}
        onTweet={() => {}}
      />
    );

    const back = screen.getByLabelText('Back');
    expect(back).toHaveStyle({
      bottom: 'calc(84px + var(--torq-safe-bottom))',
      // Qortal GO's plain button, solid.
      backgroundColor: 'rgb(255, 255, 255)',
    });
    expect(screen.queryByLabelText('Create post')).toBeNull();
    fireEvent.click(back);
    expect(onBack).toHaveBeenCalled();
  });

  it('turns the post button into Back in the same place', () => {
    const { rerender } = wrap(
      <MobileNavigation onNavigate={() => {}} onTweet={() => {}} />
    );
    const post = screen.getByLabelText('Create post');
    expect(post.querySelector('[data-turn]')).toBeNull();

    rerender(
      <MobileNavigation
        showBackButton
        onNavigate={() => {}}
        onTweet={() => {}}
      />
    );

    const back = screen.getByLabelText('Back');
    expect(back).toBe(post);
    expect(back.querySelector('[data-turn]')).toContainElement(
      screen.getByTestId('ArrowBackIcon')
    );
  });

  it('lowers the back button into the menu’s corner when that hides', async () => {
    wrap(
      <MobileNavigation
        showFloatingButton={false}
        showBackButton
        onBack={() => {}}
        onNavigate={() => {}}
        onTweet={() => {}}
      />
    );
    await scrollPage(500);

    expect(screen.getByLabelText('Back')).toHaveStyle({
      pointerEvents: 'auto',
      visibility: 'visible',
      transform: 'translateY(64px)',
    });
    expect(screen.getByLabelText('Menu', { selector: 'button' })).toHaveStyle({
      visibility: 'hidden',
    });
  });

  it('shows scroll to top as the third round button past 400px', async () => {
    wrap(<MobileNavigation onNavigate={() => {}} onTweet={() => {}} />);
    const top = screen.getByLabelText('Scroll to top');
    expect(top).toHaveStyle({
      bottom: 'calc(148px + var(--torq-safe-bottom))',
      visibility: 'hidden',
    });

    // Reading down hides it with the others; a move back up brings it.
    await scrollPage(500);
    expect(top).toHaveStyle({ visibility: 'hidden' });
    await scrollPage(470);
    expect(top).toHaveStyle({
      visibility: 'visible',
      pointerEvents: 'auto',
      backgroundColor: 'rgb(255, 255, 255)',
    });
  });

  it('hides every round button at once while the Home composer is open', () => {
    const { rerender } = wrap(
      <MobileNavigation forceHidden onNavigate={() => {}} onTweet={() => {}} />
    );
    for (const name of ['Menu', 'Create post', 'Scroll to top']) {
      const button = screen.getByLabelText(name, { selector: 'button' });
      // No fade: the keyboard is about to resize the page.
      expect(button).toHaveStyle({ visibility: 'hidden', transition: 'none' });
    }

    rerender(<MobileNavigation onNavigate={() => {}} onTweet={() => {}} />);
    const menu = screen.getByLabelText('Menu', { selector: 'button' });
    expect(menu).toHaveStyle({ visibility: 'visible' });
    expect(getComputedStyle(menu).transition).toContain(
      'transform 260ms cubic-bezier(0.2, 0.9, 0.25, 1) 0ms'
    );
  });

  it('hides the round buttons while a phone reply is being written', () => {
    const width = window.innerWidth;
    Object.defineProperty(window, 'innerWidth', {
      configurable: true,
      value: 390,
    });
    wrap(
      <>
        <MobileNavigation
          showFloatingButton={false}
          showBackButton
          onBack={() => {}}
          onNavigate={() => {}}
          onTweet={() => {}}
        />
        <NewPostInput userName="alice" isReplying />
      </>
    );

    const back = screen.getByLabelText('Back');
    const menu = screen.getByLabelText('Menu', { selector: 'button' });
    expect(back).toHaveStyle({ visibility: 'visible' });
    fireEvent.focus(screen.getByTestId('new-post-composer'));
    // Still there, so it can come back with a fade.
    expect(screen.getByLabelText('Back')).toBe(back);
    expect(back).toHaveStyle({ visibility: 'hidden', pointerEvents: 'none' });
    expect(menu).toHaveStyle({ visibility: 'hidden' });
    fireEvent.blur(screen.getByTestId('new-post-composer'));
    expect(back).toHaveStyle({ visibility: 'visible' });
    expect(menu).toHaveStyle({ visibility: 'visible' });
    Object.defineProperty(window, 'innerWidth', {
      configurable: true,
      value: width,
    });
  });

  it('keeps the back button hidden until the keyboard closes', () => {
    resetKeyboardPlacement();
    const width = window.innerWidth;
    const height = window.innerHeight;
    const previousViewport = window.visualViewport;
    const listeners = new Set<() => void>();
    const viewport = {
      height: 800,
      offsetTop: 0,
      width: 390,
      addEventListener(_type: string, fn: () => void) {
        listeners.add(fn);
      },
      removeEventListener(_type: string, fn: () => void) {
        listeners.delete(fn);
      },
    };
    Object.defineProperty(window, 'innerWidth', {
      configurable: true,
      value: 390,
    });
    Object.defineProperty(window, 'innerHeight', {
      configurable: true,
      value: 800,
    });
    Object.defineProperty(window, 'visualViewport', {
      configurable: true,
      value: viewport,
    });

    wrap(
      <MobileNavigation
        showFloatingButton={false}
        showBackButton
        onBack={() => {}}
        onNavigate={() => {}}
        onTweet={() => {}}
      />
    );
    const back = screen.getByLabelText('Back');

    act(() => pushReplyComposer());
    expect(back).toHaveStyle({ visibility: 'hidden' });

    act(() => {
      viewport.height = 420;
      listeners.forEach((listener) => listener());
    });
    act(() => popReplyComposer());
    expect(back).toHaveStyle({ visibility: 'hidden' });

    act(() => {
      viewport.height = 800;
      listeners.forEach((listener) => listener());
    });
    expect(back).toHaveStyle({ visibility: 'visible' });

    Object.defineProperty(window, 'innerWidth', {
      configurable: true,
      value: width,
    });
    Object.defineProperty(window, 'innerHeight', {
      configurable: true,
      value: height,
    });
    Object.defineProperty(window, 'visualViewport', {
      configurable: true,
      value: previousViewport,
    });
  });

  it('brings the round buttons back after the Home composer once the keyboard has closed', () => {
    resetKeyboardPlacement();
    const width = window.innerWidth;
    const height = window.innerHeight;
    const previousViewport = window.visualViewport;
    const listeners = new Set<() => void>();
    const viewport = {
      height: 800,
      offsetTop: 0,
      width: 390,
      addEventListener(_type: string, fn: () => void) {
        listeners.add(fn);
      },
      removeEventListener(_type: string, fn: () => void) {
        listeners.delete(fn);
      },
    };
    Object.defineProperty(window, 'innerWidth', {
      configurable: true,
      value: 390,
    });
    Object.defineProperty(window, 'innerHeight', {
      configurable: true,
      value: 800,
    });
    Object.defineProperty(window, 'visualViewport', {
      configurable: true,
      value: viewport,
    });

    const { rerender } = wrap(
      <MobileNavigation forceHidden onNavigate={() => {}} onTweet={() => {}} />
    );
    const menu = screen.getByLabelText('Menu', { selector: 'button' });
    act(() => {
      viewport.height = 420;
      listeners.forEach((listener) => listener());
    });

    // The composer lets go while the keys are still closing: growing in
    // now would put the buttons above the keyboard.
    rerender(<MobileNavigation onNavigate={() => {}} onTweet={() => {}} />);
    expect(menu).toHaveStyle({ visibility: 'hidden', transition: 'none' });

    act(() => {
      viewport.height = 800;
      listeners.forEach((listener) => listener());
    });
    expect(menu).toHaveStyle({ visibility: 'visible' });
    expect(getComputedStyle(menu).transition).toContain('transform 260ms');

    Object.defineProperty(window, 'innerWidth', {
      configurable: true,
      value: width,
    });
    Object.defineProperty(window, 'innerHeight', {
      configurable: true,
      value: height,
    });
    Object.defineProperty(window, 'visualViewport', {
      configurable: true,
      value: previousViewport,
    });
  });

  it('keeps mobile profile, bookmarks, and settings reachable', () => {
    wrap(<MobileNavigation onNavigate={() => {}} onTweet={() => {}} />);

    fireEvent.click(screen.getByLabelText('Menu', { selector: 'button' }));
    const sideBar = screen.getByRole('presentation');
    for (const page of [/Home/, /Profile/, /Bookmarks/, /Settings/]) {
      expect(
        within(sideBar).getByRole('button', { name: page })
      ).toBeInTheDocument();
    }
  });
});
