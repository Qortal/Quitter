import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  fireEvent,
  render,
  screen,
  waitFor,
  within,
} from '@testing-library/react';
import { ThemeProvider, createTheme } from '@mui/material/styles';
import { MemoryRouter, Route, Routes, useParams } from 'react-router-dom';
import { createTestStore, jotaiWrapper } from '../../test/jotaiTestHelpers';

vi.mock('qapp-core', () => ({
  useGlobal: () => ({ auth: { name: 'Bob' } }),
  // The unsalted hash Q-Tube names its comments with.
  hashWordWithoutPublicSalt: async (word: string, length: number) => {
    const digest = await crypto.subtle.digest(
      'SHA-256',
      new TextEncoder().encode(word)
    );
    return btoa(String.fromCharCode(...new Uint8Array(digest)))
      .replace(/\+/g, '.')
      .replace(/\//g, '~')
      .replace(/_/g, '!')
      .replace(/=+$/, '')
      .slice(0, length);
  },
}));

vi.mock('../../components/QortalAvatar', () => ({
  QortalAvatar: () => <span />,
}));

import {
  Tqc1CommentsButton,
  type Tqc1CommentsTarget,
} from '../../components/tqc1/Tqc1CommentsButton';
import { CHAIN_TIP_KEY } from '../../components/tqc1/Tqc1CommentsPanel';
import {
  buildDescription,
  commentIdentifier,
  foreignParentKey,
  threadKey,
  tqc1Subjects,
  type Tqc1Row,
} from '../../utils/tqc1';
import { resetTqc1Cache } from '../../utils/tqc1Qdn';
import {
  qtubeCommentPrefix,
  resetOlderCommentsCache,
} from '../../utils/olderComments';

const VIDEO = 'qtube_vid_jason-crowe-mike-winner-presen_ts0H58_metadata';
const target: Tqc1CommentsTarget = {
  subject: tqc1Subjects.qdn('DOCUMENT', 'WINNER', VIDEO),
  subjectPublisher: 'WINNER',
  title: 'Jason Crowe and Mike',
  older: { app: 'Q-Tube', metadataIdentifier: VIDEO },
};

let rows: Tqc1Row[] = [];
const request = vi.fn(async (params: Record<string, unknown>) => {
  if (params.action === 'SEARCH_QDN_RESOURCES') return rows;
  return true;
});

let qtubeRows: unknown[] = [];
const qtubeTexts: Record<string, string> = {};
const fetchMock = vi.fn(async (url: string) => {
  if (url.startsWith('/arbitrary/resources/search')) {
    return new Response(JSON.stringify(qtubeRows));
  }
  const identifier = decodeURIComponent(url.split('/').pop() || '');
  const text = qtubeTexts[identifier];
  return text === undefined
    ? new Response('', { status: 404 })
    : new Response(text);
});

beforeEach(() => {
  resetTqc1Cache();
  resetOlderCommentsCache();
  rows = [];
  qtubeRows = [];
  request.mockClear();
  fetchMock.mockClear();
  localStorage.removeItem(CHAIN_TIP_KEY);
  (globalThis as unknown as { qortalRequest: unknown }).qortalRequest = request;
  vi.stubGlobal('fetch', fetchMock);
});

afterEach(() => {
  delete (globalThis as unknown as { qortalRequest?: unknown }).qortalRequest;
  vi.unstubAllGlobals();
});

async function seedThread() {
  const S = await threadKey(target.subject);
  const prefix = (await qtubeCommentPrefix(VIDEO)) as string;
  const qtubeId = `${prefix}base_0UTQrlA`;
  qtubeRows = [{ name: 'igorcoin', identifier: qtubeId, created: 1000 }];
  qtubeTexts[qtubeId] = 'Great stuff from Q-Tube!';
  const answerKey = await foreignParentKey('BLOG_COMMENT', 'igorcoin', qtubeId);
  rows = [
    {
      name: 'Alice',
      identifier: commentIdentifier(S, '0', 'aaaaaaaaaaaa'),
      service: 'COMMENT',
      size: 120,
      created: 2000,
      metadata: { description: buildDescription({ text: 'Hello from Torq' }) },
    },
    {
      name: 'Carol',
      identifier: commentIdentifier(S, answerKey, 'cccccccccccc'),
      service: 'COMMENT',
      size: 120,
      created: 3000,
      metadata: { description: buildDescription({ text: 'Agreed!' }) },
    },
  ];
  return { S, qtubeId };
}

function renderButton() {
  const Wrapper = jotaiWrapper(createTestStore());
  return render(
    <Wrapper>
      <ThemeProvider theme={createTheme()}>
        <Tqc1CommentsButton target={target} />
      </ThemeProvider>
    </Wrapper>
  );
}

function Profile() {
  const { name } = useParams();
  return <div data-testid="profile-page">{name}</div>;
}

describe('mentions in comments', () => {
  it('shows @{Tester GO} as @Tester GO, opening that profile', async () => {
    const S = await threadKey(target.subject);
    rows = [
      {
        name: 'Alice',
        identifier: commentIdentifier(S, '0', 'aaaaaaaaaaaa'),
        service: 'COMMENT',
        size: 120,
        created: 2000,
        metadata: {
          description: buildDescription({ text: 'Thanks @{Tester GO} and @bob' }),
        },
      },
    ];
    const Wrapper = jotaiWrapper(createTestStore());
    render(
      <Wrapper>
        <ThemeProvider theme={createTheme()}>
          <MemoryRouter initialEntries={['/']}>
            <Routes>
              <Route path="/" element={<Tqc1CommentsButton target={target} />} />
              <Route path="/user/:name" element={<Profile />} />
            </Routes>
          </MemoryRouter>
        </ThemeProvider>
      </Wrapper>
    );
    fireEvent.click(await screen.findByTestId('tqc1-comments-button'));
    const panel = await screen.findByTestId('tqc1-comments-panel');
    const comment = await within(panel).findByTestId('tqc1-comment');
    await waitFor(() =>
      expect(comment).toHaveTextContent('Thanks @Tester GO and @bob')
    );
    expect(comment).not.toHaveTextContent('{');
    const mentions = within(comment).getAllByTestId('tqc1-mention');
    expect(mentions.map((item) => item.textContent)).toEqual([
      '@Tester GO',
      '@bob',
    ]);
    fireEvent.click(mentions[0]);
    expect(await screen.findByTestId('profile-page')).toHaveTextContent(
      'Tester GO'
    );
  });
});

describe('comments on a linked Q-Tube video', () => {
  it("counts Torq Standard comments with Q-Tube's own", async () => {
    await seedThread();
    renderButton();
    const button = await screen.findByTestId('tqc1-comments-button');
    await waitFor(() => expect(button).toHaveTextContent('3'));
    expect(button).toHaveAccessibleName('Open 3 comments');
  });

  it('shows the Q-Tube comment with the answer written in Torq under it', async () => {
    await seedThread();
    renderButton();
    fireEvent.click(await screen.findByTestId('tqc1-comments-button'));
    const panel = await screen.findByTestId('tqc1-comments-panel');
    expect(await within(panel).findByText('Hello from Torq')).toBeVisible();
    const older = await within(panel).findByTestId('older-comment');
    expect(within(older).getByText('Q-Tube')).toBeVisible();
    expect(
      await within(older).findByText('Great stuff from Q-Tube!')
    ).toBeVisible();
    // Carol's answer sits inside the Q-Tube comment, not at the top level.
    expect(within(older).getByText('Agreed!')).toBeVisible();
    expect(within(panel).getByText('Comments · 3')).toBeVisible();
  });

  it('answers a Q-Tube comment in tqc1, pointing at it', async () => {
    const { S, qtubeId } = await seedThread();
    renderButton();
    fireEvent.click(await screen.findByTestId('tqc1-comments-button'));
    const older = await screen.findByTestId('older-comment');
    fireEvent.click(within(older).getAllByText('Reply')[0]);
    expect(screen.getByText('Replying to igorcoin')).toBeVisible();
    fireEvent.change(screen.getByLabelText('Comment'), {
      target: { value: 'Thanks for watching' },
    });
    fireEvent.click(screen.getByRole('button', { name: 'Post' }));
    await waitFor(() =>
      expect(
        request.mock.calls.some(([p]) => String(p.action).startsWith('PUBLISH'))
      ).toBe(true)
    );
    const call = request.mock.calls
      .map(([p]) => p)
      .find((p) => String(p.action).startsWith('PUBLISH')) as Record<
      string,
      unknown
    >;
    const resource = (
      call.action === 'PUBLISH_MULTIPLE_QDN_RESOURCES'
        ? (call.resources as Record<string, string>[])[0]
        : call
    ) as Record<string, string>;
    const key = await foreignParentKey('BLOG_COMMENT', 'igorcoin', qtubeId);
    expect(resource.service).toBe('COMMENT');
    expect(resource.identifier.startsWith(`tqc1-${S}-${key}-`)).toBe(true);
    expect(JSON.parse(atob(resource.data64))).toEqual({
      tqc: 1,
      text: 'Thanks for watching',
      parent: {
        service: 'BLOG_COMMENT',
        name: 'igorcoin',
        identifier: qtubeId,
      },
    });
  });

  it('counts the named parent when an answer to a Q-Tube comment would fit', async () => {
    await seedThread();
    renderButton();
    fireEvent.click(await screen.findByTestId('tqc1-comments-button'));
    const input = await screen.findByLabelText('Comment');
    // 150 bytes fit on the chain as a comment on the video...
    fireEvent.change(input, { target: { value: 'b'.repeat(150) } });
    expect(input).toHaveAttribute('data-on-chain', 'true');
    // ...but not as an answer, whose body names the Q-Tube comment.
    const older = await screen.findByTestId('older-comment');
    fireEvent.click(within(older).getAllByText('Reply')[0]);
    expect(input).toHaveAttribute('data-on-chain', 'false');
  });

  it('shows text larger while it fits on the chain, and tips once', async () => {
    renderButton();
    fireEvent.click(await screen.findByTestId('tqc1-comments-button'));
    const input = await screen.findByLabelText('Comment');
    fireEvent.change(input, { target: { value: 'Short and sweet' } });
    expect(input).toHaveAttribute('data-on-chain', 'true');
    fireEvent.change(input, { target: { value: 'a'.repeat(300) } });
    expect(input).toHaveAttribute('data-on-chain', 'false');
    expect(screen.getByTestId('tqc1-chain-tip')).toBeVisible();
    expect(localStorage.getItem(CHAIN_TIP_KEY)).toBe('1');
  });
});
