import { describe, expect, it, vi } from 'vitest';
import { render, screen } from '@testing-library/react';
import { ThemeProvider, createTheme } from '@mui/material/styles';

vi.mock('qapp-core', () => ({
  useGlobal: vi.fn(),
  formatTimestamp: () => '1h',
  VideoPlayer: () => null,
  Service: {},
  QortalMetadata: {},
  useBlockedNames: () => ({ addToBlockedList: vi.fn() }),
  showSuccess: vi.fn(),
  showError: vi.fn(),
}));

vi.mock('../../hooks/useReplies', () => ({
  useReplies: () => ({ count: 0, users: [], isLoading: false }),
}));
vi.mock('../../hooks/useReplyThread', () => ({
  useReplyThread: () => ({ comments: [], ready: true, isLoading: false }),
}));
vi.mock('../../hooks/useReposts', () => ({
  useReposts: () => ({ count: 0, users: [], isLoading: false }),
}));
vi.mock('../../hooks/useHasReposted', () => ({
  useHasReposted: () => ({ hasReposted: false, isLoading: false }),
}));
vi.mock('../../hooks/useHasLiked', () => ({
  useHasLiked: () => ({ hasLiked: false, isLoading: false }),
}));
vi.mock('../../hooks/useLikes', () => ({
  useLikes: () => ({ count: 0, likers: [], isLoading: false }),
}));
vi.mock('../../hooks/useVideoMetadata', () => ({
  useVideoMetadata: () => ({ videosWithMetadata: [], isLoading: false }),
}));
vi.mock('../../hooks/useParentPost', () => ({
  useParentPost: () => ({ parentPost: null, isLoadingParent: false }),
}));
vi.mock('../../hooks/useIntersectionObserver', () => ({
  useIntersectionObserver: () => true,
}));
vi.mock('../../hooks/useBlockedNames', () => ({
  useBlockedNames: () => ({
    blockedNames: new Set(),
    isLoading: false,
    error: null,
    hasFetched: true,
    refetch: vi.fn(),
  }),
}));

import { useGlobal } from 'qapp-core';
import { makeGlobalMock } from '../../test/qappCoreMock';
import { createTestStore, jotaiWrapper } from '../../test/jotaiTestHelpers';
import { bookmarksLoadedForAtom } from '../../state/global/bookmarks';
import { Post, type PostData } from '../../components/Post';

function renderOwnPost() {
  vi.mocked(useGlobal).mockReturnValue(
    makeGlobalMock({ authName: 'alice' }) as unknown as ReturnType<
      typeof useGlobal
    >
  );
  const post: PostData = {
    data: { text: 'Hello', timestamp: 1, name: 'alice' },
    qortalMetadata: {
      identifier: 'POST_1',
      name: 'alice',
      service: 'DOCUMENT',
      created: 1,
    } as PostData['qortalMetadata'],
  };
  const Wrapper = jotaiWrapper(
    createTestStore([[bookmarksLoadedForAtom, 'alice']])
  );
  return render(
    <Wrapper>
      <ThemeProvider theme={createTheme()}>
        <Post post={post} />
      </ThemeProvider>
    </Wrapper>
  );
}

/** Every rule styling this element, each with the media query it sits in. */
function rulesFor(element: Element): string[] {
  const classes = [...element.classList].filter((name) =>
    name.startsWith('css-')
  );
  const found: string[] = [];
  const visit = (rules: CSSRuleList, media: string) => {
    for (const rule of [...rules]) {
      if ('media' in rule && 'cssRules' in rule) {
        visit(
          (rule as CSSMediaRule).cssRules,
          (rule as CSSMediaRule).media.mediaText
        );
      } else if (
        'selectorText' in rule &&
        classes.some((name) =>
          (rule as CSSStyleRule).selectorText.includes(name)
        )
      ) {
        found.push(`${media} | ${rule.cssText}`);
      }
    }
  };
  for (const sheet of [...document.styleSheets]) {
    try {
      visit(sheet.cssRules, '');
    } catch {
      // A sheet from elsewhere cannot be read.
    }
  }
  return found;
}

describe('post card touch feedback', () => {
  it('tints the action buttons in the theme colour, for a mouse only', () => {
    renderOwnPost();
    const rules = rulesFor(screen.getByRole('button', { name: 'Like' }));
    const hover = rules.filter((rule) => rule.includes(':hover {'));

    expect(hover).toContainEqual(
      expect.stringMatching(
        /^\(hover: hover\) and \(pointer: fine\) \| .*background-color: rgba\(25, 118, 210, 0\.1\);.* transform: scale\(1\.1\)/
      )
    );
    expect(rules.join('\n')).not.toContain('29, 155, 240');
  });

  it('gives the ⋯ menu a fingertip-sized target without changing its look', () => {
    renderOwnPost();
    const rules = rulesFor(
      screen.getAllByRole('button', { name: 'Post actions' })[0]
    );

    expect(rules).toContainEqual(
      expect.stringMatching(
        /^\(pointer: coarse\) \| .*::after \{.*position: absolute; inset: -7px/
      )
    );
  });
});
