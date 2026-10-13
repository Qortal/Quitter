import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  fireEvent,
  render,
  screen,
  waitFor,
  within,
} from '@testing-library/react';
import { ThemeProvider, createTheme } from '@mui/material/styles';

vi.mock('qapp-core', () => ({
  useGlobal: vi.fn(() => ({ auth: { name: 'alice' } })),
}));

import { SuperLikers } from '../../components/superlikes/SuperLikers';
import {
  resetSuperLikeCaches,
  type SuperLiker,
  type SuperLikeRecord,
} from '../../utils/superLikes';

function record(overrides: Partial<SuperLikeRecord>): SuperLikeRecord {
  return {
    name: 'bob',
    identifier: 'sl-1',
    postId: 'POST_1',
    author: 'dave',
    signature: 'sig',
    emoji: '🔥',
    created: Date.now() - 60_000,
    amount: 5,
    ...overrides,
  };
}

function liker(name: string, records: SuperLikeRecord[]): SuperLiker {
  return {
    name,
    emoji: records[0].emoji,
    total: records.reduce((sum, item) => sum + (item.amount ?? 0), 0),
    count: records.length,
    latest: records[0].created,
    pending: false,
    superLikes: records,
  };
}

function renderRow(supporters: SuperLiker[], onUserClick = vi.fn()) {
  const total = supporters.reduce((sum, item) => sum + item.total, 0);
  render(
    <ThemeProvider theme={createTheme()}>
      <SuperLikers
        supporters={supporters}
        total={total}
        onUserClick={onUserClick}
      />
    </ThemeProvider>
  );
  return onUserClick;
}

afterEach(() => {
  vi.unstubAllGlobals();
  resetSuperLikeCaches();
});

describe('SuperLikers', () => {
  it('shows every message a person sent, with what they paid, when tapped', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn(
        async (url: string) =>
          new Response(
            JSON.stringify({
              message: url.includes('sl-2')
                ? 'Still thinking of it'
                : 'Great thread!',
            })
          )
      )
    );
    renderRow([
      liker('bob', [
        record({ identifier: 'sl-2', emoji: '🔥', amount: 10 }),
        record({ identifier: 'sl-1', emoji: '❤️', amount: 5 }),
      ]),
      liker('carol', [
        record({ name: 'carol', identifier: 'sl-3', message: '' }),
      ]),
    ]);

    fireEvent.click(
      screen.getByRole('button', {
        name: 'bob SuperLiked 🔥, 15 QORT · 2 SuperLikes',
      })
    );

    const sheet = await screen.findByTestId('superlikers-sheet');
    const people = within(sheet).getAllByTestId('superliker-details');
    // The one tapped comes first.
    expect(people[0]).toHaveTextContent('bob');
    expect(people[0]).toHaveTextContent('15 QORT · 2 SuperLikes');
    await waitFor(() => {
      expect(
        within(people[0]).getByText('Still thinking of it')
      ).toBeInTheDocument();
      expect(within(people[0]).getByText('Great thread!')).toBeInTheDocument();
    });
    expect(within(people[1]).getByText('No message')).toBeInTheDocument();
  });

  it('shows a few avatars and the rest behind +N', () => {
    vi.stubGlobal(
      'fetch',
      vi.fn(async () => new Response('{}'))
    );
    const many = Array.from({ length: 12 }, (_, index) =>
      liker(`user${index}`, [
        record({ name: `user${index}`, identifier: `sl-${index}` }),
      ])
    );
    renderRow(many);

    expect(screen.getAllByTestId('superliker')).toHaveLength(9);
    fireEvent.click(screen.getByRole('button', { name: '3 more' }));
    expect(screen.getAllByTestId('superliker')).toHaveLength(12);
    expect(screen.getByTestId('superlike-total')).toHaveTextContent('60 QORT');
  });

  it('opens a profile from the sheet', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn(async () => new Response('{}'))
    );
    const onUserClick = renderRow([liker('bob', [record({ message: 'Hi' })])]);

    fireEvent.click(screen.getByTestId('superlike-total'));
    const sheet = await screen.findByTestId('superlikers-sheet');
    fireEvent.click(within(sheet).getByText('bob'));
    expect(onUserClick).toHaveBeenCalledWith('bob');
  });

  describe('with a mouse', () => {
    const original = window.matchMedia;
    afterEach(() => {
      window.matchMedia = original;
    });

    function useMouse() {
      window.matchMedia = ((query: string) => ({
        matches: query.includes('hover: hover'),
        media: query,
        onchange: null,
        addListener() {},
        removeListener() {},
        addEventListener() {},
        removeEventListener() {},
        dispatchEvent: () => false,
      })) as typeof window.matchMedia;
    }

    function renderInPost() {
      vi.stubGlobal(
        'fetch',
        vi.fn(async () => new Response('{}'))
      );
      const openPost = vi.fn();
      render(
        <ThemeProvider theme={createTheme()}>
          {/* A post card stops its clicks before they reach the page. */}
          <div
            onClick={(event) => {
              event.stopPropagation();
              openPost();
            }}
          >
            <p>The post itself</p>
            <SuperLikers
              supporters={[liker('bob', [record({ message: 'Hi' })])]}
              total={5}
            />
          </div>
        </ThemeProvider>
      );
      return openPost;
    }

    it('closes the QORT breakdown when the post is clicked', async () => {
      useMouse();
      renderInPost();

      fireEvent.click(screen.getByTestId('superlike-total'));
      expect(await screen.findByTestId('superlikers-list')).toBeInTheDocument();

      fireEvent.pointerDown(screen.getByText('The post itself'));
      await waitFor(() =>
        expect(screen.queryByTestId('superlikers-list')).toBeNull()
      );
    });

    it('closes the QORT breakdown on a second click of the total', async () => {
      useMouse();
      renderInPost();
      const total = screen.getByTestId('superlike-total');

      fireEvent.click(total);
      expect(await screen.findByTestId('superlikers-list')).toBeInTheDocument();
      expect(total).toHaveAttribute('aria-expanded', 'true');

      fireEvent.pointerDown(total);
      fireEvent.click(total);
      await waitFor(() =>
        expect(screen.queryByTestId('superlikers-list')).toBeNull()
      );
    });

    it('stays open for clicks inside it', async () => {
      useMouse();
      renderInPost();

      fireEvent.click(screen.getByTestId('superlike-total'));
      const list = await screen.findByTestId('superlikers-list');
      fireEvent.pointerDown(within(list).getByText('Hi'));
      expect(screen.getByTestId('superlikers-list')).toBeInTheDocument();
    });
  });
});
