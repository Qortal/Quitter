import { describe, it, expect, vi, afterEach } from 'vitest';
import type { ReactNode } from 'react';
import { act, fireEvent, render, screen } from '@testing-library/react';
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
  const Wrapper = jotaiWrapper(createTestStore());
  return render(
    <Wrapper>
      <ThemeProvider theme={theme}>{ui}</ThemeProvider>
    </Wrapper>
  );
}

describe('mobile layout for new features', () => {
  afterEach(() => {
    resetPostNavigationSuppress();
    resetReplyComposerFocus();
    resetKeyboardPlacement();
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

  it('slides the phone bar and post button off screen', () => {
    wrap(
      <MobileNavigation
        visible={false}
        onNavigate={() => {}}
        onTweet={() => {}}
      />
    );

    expect(screen.getByLabelText('Home').parentElement).toHaveStyle({
      transform: 'translateY(110%)',
      pointerEvents: 'none',
    });
    expect(screen.getByLabelText('Create post')).toHaveStyle({
      pointerEvents: 'none',
      backgroundColor: 'rgba(25, 118, 210, 0.55)',
    });
  });

  it('puts the post back button in the compose slot under scroll-to-top', () => {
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
      bottom: 'calc(80px + var(--torq-safe-bottom))',
      backgroundColor: 'rgba(25, 118, 210, 0.55)',
    });
    expect(screen.queryByLabelText('Create post')).toBeNull();
    fireEvent.click(back);
    expect(onBack).toHaveBeenCalled();
  });

  it('lowers the back button when the phone bar hides', () => {
    wrap(
      <MobileNavigation
        visible={false}
        showFloatingButton={false}
        showBackButton
        onBack={() => {}}
        onNavigate={() => {}}
        onTweet={() => {}}
      />
    );

    expect(screen.getByLabelText('Back')).toHaveStyle({
      pointerEvents: 'auto',
      transform: 'translateY(var(--torq-mobile-nav-height))',
    });
  });

  it('hides the back button while a phone reply is being written', () => {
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

    expect(screen.getByLabelText('Back')).toBeInTheDocument();
    fireEvent.focus(screen.getByTestId('new-post-composer'));
    expect(screen.queryByLabelText('Back')).toBeNull();
    fireEvent.blur(screen.getByTestId('new-post-composer'));
    expect(screen.getByLabelText('Back')).toBeInTheDocument();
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

    act(() => pushReplyComposer());
    expect(screen.queryByLabelText('Back')).toBeNull();

    act(() => {
      viewport.height = 420;
      listeners.forEach((listener) => listener());
    });
    act(() => popReplyComposer());
    expect(screen.queryByLabelText('Back')).toBeNull();

    act(() => {
      viewport.height = 800;
      listeners.forEach((listener) => listener());
    });
    expect(screen.getByLabelText('Back')).toBeInTheDocument();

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
    wrap(<MobileNavigation />);

    expect(
      screen.getByLabelText('Profile', { hidden: true })
    ).toBeInTheDocument();
    expect(screen.getByLabelText('Home', { hidden: true })).toBeInTheDocument();
    expect(
      screen.getByLabelText('More options', { hidden: true })
    ).toBeInTheDocument();
  });
});
