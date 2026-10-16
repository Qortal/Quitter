import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { ThemeProvider, createTheme } from '@mui/material/styles';
import { MemoryRouter } from 'react-router-dom';

vi.mock('qapp-core', () => ({
  useGlobal: vi.fn(() => ({
    auth: { name: 'alice' },
    identifierOperations: {
      hashString: async (value: string) => `H${value}`,
    },
  })),
  ResourceListDisplay: () => null,
  LoaderListStatus: {},
  EnumCollisionStrength: { HIGH: 14 },
}));

vi.mock('../../hooks/useCreatorRanks', () => ({
  useCreatorRanks: () => ({ creators: [], isLoading: false, error: null }),
}));

const mockHidden = vi.hoisted(() => ({ authors: new Set<string>() }));

vi.mock('../../components/PostWrapper', () => ({
  PostWrapper: ({
    post,
  }: {
    post: { qortalMetadata: { name: string; identifier: string } };
  }) =>
    // A post from someone the viewer hid renders only the hidden marker.
    mockHidden.authors.has(post.qortalMetadata.name) ? (
      <span data-torq-hidden-post="" hidden />
    ) : (
      <div data-testid="superliked-post">
        {post.qortalMetadata.name}/{post.qortalMetadata.identifier}
      </div>
    ),
}));

vi.mock('../../utils/postQdn', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../../utils/postQdn')>()),
  fetchPost: vi.fn(async (_name: string, identifier: string) => ({
    text: `post ${identifier}`,
    timestamp: 1,
  })),
}));

import { SearchPage } from '../../components/SearchPage';
import {
  orderSuperLikedPosts,
  resetSuperLikeCaches,
  superLikeDescription,
} from '../../utils/superLikes';
import { resetFeedCounts } from '../../utils/feedCounts';
import { HIDDEN_POST_MARKER } from '../../utils/contentFilters';

const sig = (char: string) => char.repeat(20) + '1'.repeat(40) + 'b'.repeat(28);

function superLikeRow(
  identifier: string,
  name: string,
  signature: string,
  postId: string,
  author: string,
  created: number
) {
  return {
    name,
    identifier,
    created,
    metadata: {
      title: '🔥',
      description: superLikeDescription({
        authorHash: `H${author}`,
        signature,
        postId,
        author,
      }),
    },
  };
}

const owners: Record<string, string> = {
  bob: 'Qbob',
  carol: 'Qcarol',
  dave: 'Qdave',
  erin: 'Qerin',
};

beforeEach(() => {
  mockHidden.authors.clear();
  resetSuperLikeCaches();
  resetFeedCounts();
  vi.stubGlobal(
    'fetch',
    vi.fn(async (url: string) => {
      if (url.startsWith('/arbitrary/resources/search?')) {
        return new Response(
          JSON.stringify([
            superLikeRow('sl-3', 'bob', sig('C'), 'POST_old', 'dave', 3000),
            superLikeRow('sl-2', 'carol', sig('B'), 'POST_new', 'erin', 2000),
            // Never paid: it doesn't count, so its post isn't listed.
            superLikeRow('sl-x', 'carol', sig('X'), 'POST_fake', 'erin', 1500),
            superLikeRow('sl-1', 'carol', sig('A'), 'POST_old', 'dave', 1000),
          ])
        );
      }
      const name = url.match(/^\/names\/(.+)$/)?.[1];
      if (name) {
        return new Response(
          JSON.stringify({ owner: owners[decodeURIComponent(name)] })
        );
      }
      const signature = url.match(/^\/transactions\/signature\/(.+)$/)?.[1];
      const paid: Record<string, [string, string, number]> = {
        [sig('A')]: ['Qcarol', 'Qdave', 1000],
        [sig('B')]: ['Qcarol', 'Qerin', 2000],
        [sig('C')]: ['Qbob', 'Qdave', 3000],
      };
      const tx = signature ? paid[signature] : undefined;
      if (tx) {
        return new Response(
          JSON.stringify({
            type: 'PAYMENT',
            creatorAddress: tx[0],
            recipient: tx[1],
            timestamp: tx[2],
            amount: '2.00000000',
          })
        );
      }
      return new Response('', { status: 404 });
    })
  );
});

afterEach(() => vi.unstubAllGlobals());

function renderAt(path: string) {
  return render(
    <MemoryRouter initialEntries={[path]}>
      <ThemeProvider theme={createTheme()}>
        <SearchPage />
      </ThemeProvider>
    </MemoryRouter>
  );
}

describe("Discover's SuperLiked tab", () => {
  it('lists paid-for SuperLiked posts, the latest SuperLiked first', async () => {
    renderAt('/search/superliked');

    expect(screen.getByRole('button', { name: 'SuperLiked' })).toHaveAttribute(
      'aria-pressed',
      'true'
    );
    expect(
      screen.getByText(
        'Posts people sent QORT to, the latest SuperLiked first.'
      )
    ).toBeInTheDocument();

    await waitFor(() =>
      expect(
        screen.getAllByTestId('superliked-post').map((post) => post.textContent)
      ).toEqual(['dave/POST_old', 'erin/POST_new'])
    );
  });

  it('opens from the tab row', async () => {
    renderAt('/search/creators');
    fireEvent.click(screen.getByRole('button', { name: 'SuperLiked' }));
    expect(screen.getByRole('button', { name: 'SuperLiked' })).toHaveAttribute(
      'aria-pressed',
      'true'
    );
    await waitFor(() =>
      expect(screen.getAllByTestId('superliked-post')).toHaveLength(2)
    );
  });

  it('keeps the other posts when one is from someone you hid', async () => {
    mockHidden.authors.add('dave');
    renderAt('/search/superliked');

    await waitFor(() =>
      expect(
        screen.getAllByTestId('superliked-post').map((post) => post.textContent)
      ).toEqual(['erin/POST_new'])
    );
    // The page hides the hidden marker's parent. That has to be the post's
    // own row: when it was the list, one hidden post blanked the whole tab.
    const marker = screen
      .getByTestId('superliked-posts')
      .querySelector(`[${HIDDEN_POST_MARKER}]`);
    expect(marker?.parentElement?.getAttribute('data-testid')).toBe(
      'superliked-row'
    );
    expect(
      marker?.parentElement?.querySelector('[data-testid="superliked-post"]')
    ).toBeNull();
  });
});

describe('orderSuperLikedPosts', () => {
  it('puts each post once, where its newest SuperLike puts it', () => {
    const record = (postId: string, author: string, created: number) => ({
      name: 'x',
      identifier: `${postId}-${created}`,
      postId,
      author,
      signature: 's',
      emoji: '❤️',
      created,
    });
    expect(
      orderSuperLikedPosts([
        record('A', 'dave', 1),
        record('B', 'erin', 2),
        record('A', 'Dave', 3),
      ]).map((post) => post.postId)
    ).toEqual(['A', 'B']);
  });
});
