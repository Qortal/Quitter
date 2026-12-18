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

/** Who is signed in; a test can change it. */
const viewer = vi.hoisted(() => ({
  auth: { name: 'Bob', address: 'Q-owner-of-Bob' } as {
    name?: string;
    address?: string;
  },
}));

vi.mock('qapp-core', () => {
  // SubWire's hash, faked: the same value always gives the same text.
  const identifierOperations = {
    hashString: async (value: string) => `h${value.length}${value.slice(-6)}`,
  };
  return {
    EnumCollisionStrength: { HIGH: 'HIGH' },
    useGlobal: () => ({ auth: viewer.auth, identifierOperations }),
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
  };
});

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
  nameKey,
  threadKey,
  tqc1Subjects,
  type Tqc1Row,
} from '../../utils/tqc1';
import { resetTqc1Cache } from '../../utils/tqc1Qdn';
import { resetChainPaymentCaches } from '../../utils/chainPayments';
import { resetTqc1TipCaches } from '../../utils/tqc1Tips';
import { resetSubwireTipStore } from '../../utils/subwireTips';
import { qtubeSuperLikePrefixes } from '../../utils/qtubeStats';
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
/** SubWire's tip records (DOCUMENT searches). */
let documentRows: Tqc1Row[] = [];
/** Comment bodies by `name|identifier`, for a fetch. */
let bodies: Record<string, unknown> = {};
/** Hub's answers to the next publishes, in turn; true once they run out. */
let publishAnswers: unknown[] = [];
const request = vi.fn(async (params: Record<string, unknown>) => {
  if (params.action === 'SEARCH_QDN_RESOURCES') {
    return params.service === 'DOCUMENT' ? documentRows : rows;
  }
  if (params.action === 'FETCH_QDN_RESOURCE') {
    return bodies[`${params.name}|${params.identifier}`] ?? true;
  }
  if (params.action === 'SEND_COIN') {
    return {
      signature:
        '4PaidByBobXn7pK2rT9wYbZcDuEgHjKmNpQrStUvWxYz123456789abcdefghijkmnopqrstuvwxyzABCDEFGH',
    };
  }
  if (String(params.action).startsWith('PUBLISH') && publishAnswers.length) {
    const answer = publishAnswers.shift();
    if (answer instanceof Error) throw answer;
    return answer;
  }
  return true;
});

let qtubeRows: unknown[] = [];
const qtubeTexts: Record<string, string> = {};
/** Q-Tube's SuperLike comments, and the payments they name. */
let superLikeRows: Array<{ identifier: string }> = [];
let payments: Record<string, unknown> = {};
/** The viewer's balance in QORT; null: it can't be read. */
let balance: number | null = 100;
/** Names that have no owner address. */
let unowned: string[] = [];
const json = (value: unknown) => new Response(JSON.stringify(value));
const fetchMock = vi.fn(async (url: string) => {
  if (url.startsWith('/arbitrary/resources/search')) {
    const params = new URL(url, 'http://node').searchParams;
    const wanted = params.get('identifier') || '';
    if (wanted.startsWith('qtube_superlike_')) {
      return json(
        superLikeRows.filter((row) => row.identifier.startsWith(wanted))
      );
    }
    // Q-Tube's likes and the video's own document: none here.
    if (params.get('service') !== 'BLOG_COMMENT') return json([]);
    return json(qtubeRows);
  }
  if (url.startsWith('/names/')) {
    const name = decodeURIComponent(url.slice('/names/'.length));
    if (unowned.includes(name)) return new Response('', { status: 404 });
    return json({ name, owner: `Q-owner-of-${name}` });
  }
  if (url.startsWith('/addresses/balance/')) {
    return balance === null
      ? new Response('', { status: 500 })
      : new Response(String(balance));
  }
  if (url.startsWith('/transactions/signature/')) {
    const payment = payments[url.split('/').pop() || ''];
    return payment ? json(payment) : new Response('', { status: 404 });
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
  documentRows = [];
  bodies = {};
  qtubeRows = [];
  superLikeRows = [];
  payments = {};
  publishAnswers = [];
  balance = 100;
  unowned = [];
  viewer.auth = { name: 'Bob', address: 'Q-owner-of-Bob' };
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

function renderButton(shown: Tqc1CommentsTarget = target) {
  const Wrapper = jotaiWrapper(createTestStore());
  return render(
    <Wrapper>
      <ThemeProvider theme={createTheme()}>
        <Tqc1CommentsButton target={shown} />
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
          description: buildDescription({
            text: 'Thanks @{Tester GO} and @bob',
          }),
        },
      },
    ];
    const Wrapper = jotaiWrapper(createTestStore());
    render(
      <Wrapper>
        <ThemeProvider theme={createTheme()}>
          <MemoryRouter initialEntries={['/']}>
            <Routes>
              <Route
                path="/"
                element={<Tqc1CommentsButton target={target} />}
              />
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

  it('opens the video in Q-Tube from a Q-Tube comment’s label', async () => {
    await seedThread();
    renderButton();
    fireEvent.click(await screen.findByTestId('tqc1-comments-button'));
    const panel = await screen.findByTestId('tqc1-comments-panel');
    const older = await within(panel).findByTestId('older-comment');
    const label = within(older).getByRole('button', {
      name: 'Written in Q-Tube. Open it in Q-Tube',
    });
    request.mockClear();
    fireEvent.click(label);
    await waitFor(() =>
      expect(request).toHaveBeenCalledWith({
        action: 'OPEN_NEW_TAB',
        qortalLink: `qortal://APP/Q-Tube/video/WINNER/${VIDEO}`,
      })
    );
    // The panel stays open.
    expect(screen.getByTestId('tqc1-comments-panel')).toBeVisible();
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

describe('SuperLikes in the comments of a Q-Tube video', () => {
  const SIGNATURE = `${'A'.repeat(20)}${'2'.repeat(30)}`;

  /**
   * Alice's SuperLike on a video of WINNER's, WINNER's tqc1 answer and Bob's
   * older one. Each test has a video of its own, so work another test left
   * running can't fill this one's caches.
   */
  async function seedSuperLike(video: string, { paid = true } = {}) {
    const shown: Tqc1CommentsTarget = {
      subject: tqc1Subjects.qdn('DOCUMENT', 'WINNER', video),
      subjectPublisher: 'WINNER',
      title: 'A video with a SuperLike',
      older: { app: 'Q-Tube', metadataIdentifier: video, channel: 'WINNER' },
    };
    const S = await threadKey(shown.subject);
    const [likePrefix] = await qtubeSuperLikePrefixes(video);
    const likeId = `${likePrefix}Ab1xYz9`;
    const commentPrefix = (await qtubeCommentPrefix(video)) as string;
    const olderAnswer = `${commentPrefix}reply_b1xYz9_Qw3rTy7`;
    const likeKey = await foreignParentKey('BLOG_COMMENT', 'Alice', likeId);
    const answersAlice = await nameKey('Alice');
    superLikeRows = [
      {
        name: 'Alice',
        identifier: likeId,
        created: 5000,
        size: 600,
        metadata: {
          description: `**sig:${SIGNATURE};FOR096:WINNER_qtube_sl;nm:WINNER**`,
        },
      } as { identifier: string },
    ];
    payments[SIGNATURE] = {
      type: 'PAYMENT',
      recipient: 'Q-owner-of-WINNER',
      amount: paid ? '5' : '0.5',
      timestamp: 4990,
    };
    qtubeTexts[likeId] = JSON.stringify({
      comment: 'Love this film!',
      transactionReference: SIGNATURE,
    });
    qtubeRows = [{ name: 'Bob', identifier: olderAnswer, created: 6000 }];
    qtubeTexts[olderAnswer] = 'Older thanks';
    rows = [
      {
        name: 'WINNER',
        identifier: commentIdentifier(S, likeKey, 'dddddddddddd'),
        service: 'COMMENT',
        size: 120,
        created: 7000,
        metadata: {
          description: buildDescription({
            text: 'Thanks Alice!',
            answersKey: answersAlice,
          }),
        },
      },
    ];
    return { shown, S, likeId, likeKey };
  }

  it('shows each SuperLike with its answers under it, not at the top', async () => {
    const { shown } = await seedSuperLike(
      'qtube_vid_superlike-shown_aaa111_metadata'
    );
    renderButton(shown);
    const button = await screen.findByTestId('tqc1-comments-button');
    await waitFor(() => expect(button).toHaveTextContent('2'));
    fireEvent.click(button);
    const panel = await screen.findByTestId('tqc1-comments-panel');
    const like = await within(panel).findByTestId('qtube-superlike-comment');
    expect(within(like).getByText('Alice')).toBeVisible();
    expect(within(like).getByLabelText('SuperLike of 5 QORT')).toBeVisible();
    expect(await within(like).findByText('Love this film!')).toBeVisible();
    // Both answers, the tqc1 one and Q-Tube's older one, sit inside it.
    expect(within(like).getByText('Thanks Alice!')).toBeVisible();
    expect(await within(like).findByText('Older thanks')).toBeVisible();
    expect(within(panel).getAllByText('Thanks Alice!')).toHaveLength(1);
    expect(within(panel).getAllByTestId('tqc1-comment')).toHaveLength(1);
    expect(within(panel).getAllByTestId('older-comment')).toHaveLength(1);
    expect(within(panel).getByText('Comments · 2')).toBeVisible();
    expect(within(panel).queryByText(/No comments yet/)).toBeNull();
  });

  it('answers a SuperLike in tqc1, to the person who sent it', async () => {
    const { shown, S, likeId, likeKey } = await seedSuperLike(
      'qtube_vid_superlike-answered_bbb222_metadata'
    );
    renderButton(shown);
    fireEvent.click(await screen.findByTestId('tqc1-comments-button'));
    const like = await screen.findByTestId('qtube-superlike-comment');
    // The SuperLike's own Reply comes first, before its answers'.
    fireEvent.click(within(like).getAllByText('Reply')[0]);
    expect(screen.getByText('Replying to Alice’s SuperLike')).toBeVisible();
    fireEvent.change(screen.getByLabelText('Comment'), {
      target: { value: 'Glad you liked it' },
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
    expect(resource.identifier.startsWith(`tqc1-${S}-${likeKey}-`)).toBe(true);
    expect(JSON.parse(atob(resource.data64))).toEqual({
      tqc: 1,
      text: 'Glad you liked it',
      parent: { service: 'BLOG_COMMENT', name: 'Alice', identifier: likeId },
    });
    expect(resource.description).toContain(`~r:${await nameKey('Alice')}~`);
  });

  it('keeps an answer to a SuperLike its answer when it is edited', async () => {
    const { shown, S, likeId, likeKey } = await seedSuperLike(
      'qtube_vid_superlike-edited_ddd444_metadata'
    );
    // Bob's own answer this time, so he can edit it.
    rows = [
      {
        name: 'Bob',
        identifier: commentIdentifier(S, likeKey, 'eeeeeeeeeeee'),
        service: 'COMMENT',
        size: 120,
        created: 7000,
        metadata: {
          description: buildDescription({
            text: 'Thanks Alice!',
            answersKey: await nameKey('Alice'),
          }),
        },
      },
    ];
    bodies[`Bob|${commentIdentifier(S, likeKey, 'eeeeeeeeeeee')}`] = {
      tqc: 1,
      text: 'Thanks Alice!',
      parent: { service: 'BLOG_COMMENT', name: 'Alice', identifier: likeId },
    };
    renderButton(shown);
    fireEvent.click(await screen.findByTestId('tqc1-comments-button'));
    const like = await screen.findByTestId('qtube-superlike-comment');
    await within(like).findByText('Thanks Alice!');
    // Bob's older answer has its own Edit: this is the tqc1 one's.
    const answer = within(like).getByTestId('tqc1-comment');
    fireEvent.click(within(answer).getByText('Edit'));
    fireEvent.change(screen.getByLabelText('Edit comment'), {
      target: { value: 'Thanks so much, Alice!' },
    });
    fireEvent.click(screen.getByRole('button', { name: 'Save' }));
    await waitFor(() =>
      expect(
        request.mock.calls.some(([p]) => String(p.action).startsWith('PUBLISH'))
      ).toBe(true)
    );
    const call = request.mock.calls
      .map(([p]) => p)
      .find((p) => String(p.action).startsWith('PUBLISH')) as Record<
      string,
      string
    >;
    expect(call.identifier).toBe(commentIdentifier(S, likeKey, 'eeeeeeeeeeee'));
    expect(JSON.parse(atob(call.data64))).toMatchObject({
      text: 'Thanks so much, Alice!',
      parent: { service: 'BLOG_COMMENT', name: 'Alice', identifier: likeId },
    });
    expect(call.description).toContain(`~r:${await nameKey('Alice')}~`);
  });

  it("edits the viewer's own SuperLike message, keeping its payment", async () => {
    const { shown, likeId } = await seedSuperLike(
      'qtube_vid_superlike-own_eee555_metadata'
    );
    // Bob sent this one.
    superLikeRows = superLikeRows.map((row) => ({ ...row, name: 'Bob' }));
    renderButton(shown);
    fireEvent.click(await screen.findByTestId('tqc1-comments-button'));
    const like = await screen.findByTestId('qtube-superlike-comment');
    await within(like).findByText('Love this film!');
    fireEvent.click(within(like).getAllByText('Edit')[0]);
    const box = await screen.findByLabelText('Edit SuperLike message');
    await waitFor(() => expect(box).toHaveValue('Love this film!'));
    fireEvent.change(box, { target: { value: 'Still my favourite film' } });
    fireEvent.click(screen.getByRole('button', { name: 'Save' }));
    await waitFor(() =>
      expect(
        request.mock.calls.some(([p]) => p.action === 'PUBLISH_QDN_RESOURCE')
      ).toBe(true)
    );
    const call = request.mock.calls
      .map(([p]) => p)
      .find((p) => p.action === 'PUBLISH_QDN_RESOURCE') as Record<
      string,
      string
    >;
    expect(call).toMatchObject({
      name: 'Bob',
      service: 'BLOG_COMMENT',
      identifier: likeId,
      description: `**sig:${SIGNATURE};FOR096:WINNER_qtube_sl;nm:WINNER**`,
      filename: 'superlike_metadata.json',
    });
    expect(JSON.parse(atob(call.data64))).toEqual({
      comment: 'Still my favourite film',
      transactionReference: SIGNATURE,
    });
    expect(
      await within(like).findByText('Still my favourite film')
    ).toBeVisible();
    expect(within(like).queryByText('Love this film!')).toBeNull();
  });

  it("edits the viewer's own older Q-Tube comment as Q-Tube reads it", async () => {
    const { shown } = await seedSuperLike(
      'qtube_vid_superlike-older-own_fff666_metadata'
    );
    renderButton(shown);
    fireEvent.click(await screen.findByTestId('tqc1-comments-button'));
    // Alice's SuperLike isn't Bob's: only his older answer has Edit.
    const older = await screen.findByTestId('older-comment');
    await within(older).findByText('Older thanks');
    expect(within(older).getAllByText('Edit')).toHaveLength(1);
    fireEvent.click(within(older).getByText('Edit'));
    const box = await screen.findByLabelText('Edit reply');
    await waitFor(() => expect(box).toHaveValue('Older thanks'));
    // Q-Tube keeps comments to 200 characters.
    expect(box).toHaveAttribute('maxlength', '200');
    fireEvent.change(box, { target: { value: 'Older thanks, again' } });
    fireEvent.click(screen.getByRole('button', { name: 'Save' }));
    await waitFor(() =>
      expect(
        request.mock.calls.some(([p]) => p.action === 'PUBLISH_QDN_RESOURCE')
      ).toBe(true)
    );
    const call = request.mock.calls
      .map(([p]) => p)
      .find((p) => p.action === 'PUBLISH_QDN_RESOURCE') as Record<
      string,
      string
    >;
    const olderId = (qtubeRows[0] as { identifier: string }).identifier;
    expect(call).toMatchObject({
      name: 'Bob',
      service: 'BLOG_COMMENT',
      identifier: olderId,
    });
    expect(atob(call.data64)).toBe('Older thanks, again');
    expect(await within(older).findByText('Older thanks, again')).toBeVisible();
    expect(within(older).getByText(/· edited/)).toBeVisible();
    // Q-Tube has no way to delete these.
    expect(within(older).queryByText('Delete')).toBeNull();
  });

  it("gives other people's SuperLikes and older comments no Edit", async () => {
    const { shown } = await seedSuperLike(
      'qtube_vid_superlike-others_ggg777_metadata'
    );
    qtubeRows = qtubeRows.map((row) => ({
      ...(row as object),
      name: 'Carol',
    }));
    renderButton(shown);
    fireEvent.click(await screen.findByTestId('tqc1-comments-button'));
    const like = await screen.findByTestId('qtube-superlike-comment');
    await within(like).findByText('Love this film!');
    await within(like).findByText('Older thanks');
    expect(within(like).queryByText('Edit')).toBeNull();
    expect(within(like).getAllByText('Reply').length).toBeGreaterThan(0);
  });

  it('shows the answers at the top when their SuperLike is not there', async () => {
    // Under 1 QORT: Q-Tube doesn't count it, so neither does Torq.
    const { shown } = await seedSuperLike(
      'qtube_vid_superlike-unpaid_ccc333_metadata',
      { paid: false }
    );
    renderButton(shown);
    fireEvent.click(await screen.findByTestId('tqc1-comments-button'));
    const panel = await screen.findByTestId('tqc1-comments-panel');
    expect(await within(panel).findByText('Thanks Alice!')).toBeVisible();
    expect(await within(panel).findByText('Older thanks')).toBeVisible();
    expect(within(panel).queryByTestId('qtube-superlike-comment')).toBeNull();
    expect(within(panel).getByText('Comments · 2')).toBeVisible();
  });
});

describe('tips on comments', () => {
  const SIGNATURE =
    '5HzeBMBKyC4jWPv9zwKUfG6y2MWiAnQ6vTxMQDBzVgCd4Uoy4LBsnezkD5v9jyih4v9nduu4c4cKhm3r6aCzzG1C';
  const AUTHOR = 'Simon James';
  let article = 0;

  beforeEach(() => {
    resetChainPaymentCaches();
    resetTqc1TipCaches();
  });

  /** A SubWire article's thread (one per test) with one tipped comment. */
  async function seedTip({
    name = 'Alice',
    paid = {},
    hiddenByAuthor = false,
  }: {
    name?: string;
    paid?: Record<string, unknown> | null;
    hiddenByAuthor?: boolean;
  } = {}) {
    article += 1;
    const identifier = `7l1NGsWiY0SgPb-FJVWQM-T60ZadsfPsbLTh-TipTest${article}-v1`;
    const subject = tqc1Subjects.qdn('DOCUMENT', AUTHOR, identifier);
    const S = await threadKey(subject);
    const created = Date.now() - 60_000;
    const comment = commentIdentifier(S, '0', 'tttttttttttt');
    rows = [
      {
        name,
        identifier: comment,
        service: 'COMMENT',
        size: 200,
        created,
        metadata: {
          description: buildDescription({
            app: 'SubWire',
            answersKey: await nameKey(AUTHOR),
            tip: { amountText: '5', signature: SIGNATURE },
            text: 'Thanks for this one!',
          }),
        },
      },
      ...(hiddenByAuthor
        ? [
            {
              name: AUTHOR,
              identifier: `tqc1-${S}-owner`,
              service: 'COMMENT',
              size: 64,
              created: 1,
              metadata: { description: '~tqc1~~h:tttttttttttt~' },
            },
          ]
        : []),
    ];
    bodies[`${name}|${comment}`] = {
      tqc: 1,
      text: 'Thanks for this one!',
      tip: { signature: SIGNATURE, amount: 5 },
    };
    if (paid) {
      payments[SIGNATURE] = {
        type: 'PAYMENT',
        signature: SIGNATURE,
        creatorAddress: `Q-owner-of-${name}`,
        recipient: `Q-owner-of-${AUTHOR}`,
        amount: '5',
        timestamp: created - 30_000,
        blockHeight: 1_900_000,
        ...paid,
      };
    }
    return {
      identifier,
      target: { subject, subjectPublisher: AUTHOR, title: 'An article' },
    };
  }

  async function openPanel(shown: Tqc1CommentsTarget) {
    renderButton(shown);
    fireEvent.click(await screen.findByTestId('tqc1-comments-button'));
    const panel = await screen.findByTestId('tqc1-comments-panel');
    await within(panel).findByText('Thanks for this one!');
    return panel;
  }

  const paymentAsked = () =>
    fetchMock.mock.calls.some(([url]) =>
      String(url).startsWith('/transactions/signature/')
    );

  it('shows the badge and tints the comment when the tip checks out', async () => {
    const { target: shown } = await seedTip();
    const panel = await openPanel(shown);
    const badge = await within(panel).findByTestId('tqc1-tip-badge');
    await waitFor(() => expect(badge).toHaveAttribute('data-tip-state', 'ok'));
    expect(badge).toHaveAccessibleName('Tipped 5 QORT');
    expect(badge).toHaveTextContent('5 QORT');
    expect(panel.querySelector('[data-tipped="true"]')).not.toBeNull();
  });

  it('shows a muted badge, without the tint, while the payment is not in a block', async () => {
    const { target: shown } = await seedTip({
      paid: { blockHeight: undefined },
    });
    const panel = await openPanel(shown);
    const badge = await within(panel).findByTestId('tqc1-tip-badge');
    expect(badge).toHaveAttribute('data-tip-state', 'checking');
    expect(badge).toHaveAccessibleName('Tip of 5 QORT, checking the payment');
    expect(panel.querySelector('[data-tipped]')).toBeNull();
  });

  it('shows a plain comment when the payment does not check out', async () => {
    const { target: shown } = await seedTip({
      paid: { recipient: 'Q-someone-else' },
    });
    const panel = await openPanel(shown);
    await waitFor(() => expect(paymentAsked()).toBe(true));
    await new Promise((resolve) => setTimeout(resolve, 50));
    expect(within(panel).queryByTestId('tqc1-tip-badge')).toBeNull();
    expect(panel.querySelector('[data-tipped]')).toBeNull();
  });

  it('names the tip in the fold of a comment the author hid', async () => {
    const { target: shown } = await seedTip({ hiddenByAuthor: true });
    renderButton(shown);
    fireEvent.click(await screen.findByTestId('tqc1-comments-button'));
    const panel = await screen.findByTestId('tqc1-comments-panel');
    expect(
      await within(panel).findByText(/Hidden by Simon James · 5 QORT tip\./)
    ).toBeVisible();
    expect(within(panel).queryByTestId('tqc1-tip-badge')).toBeNull();
    fireEvent.click(within(panel).getByText('Show'));
    expect(await within(panel).findByTestId('tqc1-tip-badge')).toBeVisible();
  });

  it('says the tip will no longer show when you delete your tipped comment', async () => {
    const { target: shown } = await seedTip({ name: 'Bob' });
    const panel = await openPanel(shown);
    const badge = await within(panel).findByTestId('tqc1-tip-badge');
    await waitFor(() => expect(badge).toHaveAttribute('data-tip-state', 'ok'));
    fireEvent.click(within(panel).getByText('Delete'));
    expect(
      await screen.findByText(
        /Your tip will no longer show with this comment\./
      )
    ).toBeVisible();
  });

  it('says the tip stays on the article when SubWire recorded it', async () => {
    const { identifier, target: shown } = await seedTip({ name: 'Bob' });
    const hash = (value: string) => `h${value.length}${value.slice(-6)}`;
    documentRows = [
      {
        name: 'Bob',
        identifier: `${hash('tip')}${hash(identifier)}AbCd1234`,
        service: 'DOCUMENT',
        size: 300,
        created: Date.now() - 50_000,
        metadata: {
          description: `~sig${SIGNATURE}~,~p${identifier}~,~to${AUTHOR}~,~a5~`,
        },
      },
    ];
    const panel = await openPanel(shown);
    const badge = await within(panel).findByTestId('tqc1-tip-badge');
    await waitFor(() => expect(badge).toHaveAttribute('data-tip-state', 'ok'));
    fireEvent.click(within(panel).getByText('Delete'));
    expect(
      await screen.findByText(
        /Your tip stays on the article\. The comment can't be brought back\./
      )
    ).toBeVisible();
  });
});

describe('tipping a SubWire article from its comments', () => {
  const AUTHOR = 'Simon James';
  let article = 0;

  beforeEach(() => {
    resetChainPaymentCaches();
    resetTqc1TipCaches();
    resetSubwireTipStore();
  });

  /** A public SubWire article's comments, its author tippable. */
  function articleTarget(author = AUTHOR): Tqc1CommentsTarget {
    article += 1;
    const identifier = `7l1NGsWiY0SgPb-FJVWQM-T60ZadsfPsbLTh-Tipping${article}-v1`;
    return {
      subject: tqc1Subjects.qdn('DOCUMENT', author, identifier),
      subjectPublisher: author,
      title: 'An article',
      tip: { app: 'subwire', article: identifier, author },
    };
  }

  async function openEmpty(shown: Tqc1CommentsTarget) {
    renderButton(shown);
    fireEvent.click(await screen.findByTestId('tqc1-comments-button'));
    const panel = await screen.findByTestId('tqc1-comments-panel');
    await within(panel).findByText(/No comments yet\./);
    return panel;
  }

  /** Lets the author's address lookup finish before looking for no button. */
  const settle = () => new Promise((resolve) => setTimeout(resolve, 30));

  const tipButton = (panel: HTMLElement) =>
    within(panel).queryByRole('button', { name: 'Tip' });

  it('puts Tip left of Post in the composer of an open thread', async () => {
    const panel = await openEmpty(articleTarget());
    const tip = await within(panel).findByRole('button', { name: 'Tip' });
    const post = within(panel).getByRole('button', { name: 'Post' });
    expect(
      tip.compareDocumentPosition(post) & Node.DOCUMENT_POSITION_FOLLOWING
    ).toBeTruthy();
  });

  it('shows no Tip without a SubWire article to tip', async () => {
    const shown = articleTarget();
    const panel = await openEmpty({ ...shown, tip: null });
    await settle();
    expect(tipButton(panel)).toBeNull();
  });

  it('shows no Tip when the thread is not the article’s', async () => {
    const shown = articleTarget();
    const other = articleTarget();
    const panel = await openEmpty({ ...shown, tip: other.tip });
    await settle();
    expect(tipButton(panel)).toBeNull();
  });

  it('shows no Tip to a viewer without a name', async () => {
    viewer.auth = { address: 'Q-owner-of-Bob' };
    const panel = await openEmpty(articleTarget());
    await settle();
    expect(
      within(panel).getByText('Sign in to Qortal to comment.')
    ).toBeVisible();
    expect(tipButton(panel)).toBeNull();
  });

  it('shows no Tip on your own article', async () => {
    const panel = await openEmpty(articleTarget('Bob'));
    await settle();
    expect(tipButton(panel)).toBeNull();
  });

  it('shows no Tip when the author has no address', async () => {
    unowned = [AUTHOR];
    const panel = await openEmpty(articleTarget());
    await settle();
    expect(tipButton(panel)).toBeNull();
  });

  it('shows no Tip in a closed thread', async () => {
    const shown = articleTarget();
    const S = await threadKey(shown.subject);
    rows = [
      {
        name: AUTHOR,
        identifier: `tqc1-${S}-owner`,
        service: 'COMMENT',
        size: 64,
        created: 1,
        metadata: { description: '~tqc1~~lock~' },
      },
    ];
    renderButton(shown);
    fireEvent.click(await screen.findByTestId('tqc1-comments-button'));
    const panel = await screen.findByTestId('tqc1-comments-panel');
    await within(panel).findByText('Comments are closed.');
    await settle();
    expect(tipButton(panel)).toBeNull();
  });

  it('hides Tip while replying', async () => {
    const shown = articleTarget();
    const S = await threadKey(shown.subject);
    rows = [
      {
        name: 'Alice',
        identifier: commentIdentifier(S, '0', 'aaaaaaaaaaaa'),
        service: 'COMMENT',
        size: 120,
        created: 2000,
        metadata: { description: buildDescription({ text: 'Nice piece' }) },
      },
    ];
    renderButton(shown);
    fireEvent.click(await screen.findByTestId('tqc1-comments-button'));
    const panel = await screen.findByTestId('tqc1-comments-panel');
    await within(panel).findByText('Nice piece');
    await within(panel).findByRole('button', { name: 'Tip' });
    fireEvent.click(within(panel).getByText('Reply'));
    expect(tipButton(panel)).toBeNull();
  });

  it('allows Send only when the balance covers the tip and its fees', async () => {
    // A tip with words in a thread with no subject record: the payment,
    // the record, the comment and the subject record each cost 0.01.
    balance = 6;
    const panel = await openEmpty(articleTarget());
    fireEvent.change(within(panel).getByRole('textbox', { name: 'Comment' }), {
      target: { value: 'Great read' },
    });
    fireEvent.click(await within(panel).findByRole('button', { name: 'Tip' }));
    const sheet = await screen.findByTestId('subwire-tip-sheet');
    await within(sheet).findByText('You have 6 QORT');
    expect(
      within(sheet).getByRole('textbox', { name: 'Words with your tip' })
    ).toHaveValue('Great read');
    const send = within(sheet).getByRole('button', { name: 'Send' });
    const amount = within(sheet).getByRole('textbox', { name: 'Tip amount' });

    fireEvent.click(within(sheet).getByRole('button', { name: '5 QORT' }));
    expect(send).toBeEnabled();
    fireEvent.click(within(sheet).getByRole('button', { name: '10 QORT' }));
    expect(send).toBeDisabled();
    fireEvent.change(amount, { target: { value: '5.96' } });
    expect(send).toBeEnabled();
    fireEvent.change(amount, { target: { value: '5.97' } });
    expect(send).toBeDisabled();
    // Without words, the tip is its record alone.
    fireEvent.change(
      within(sheet).getByRole('textbox', { name: 'Words with your tip' }),
      { target: { value: '' } }
    );
    fireEvent.change(amount, { target: { value: '5.98' } });
    expect(send).toBeEnabled();
    fireEvent.change(amount, { target: { value: '0.000000001' } });
    expect(send).toBeDisabled();
  });

  it('allows no Send while the balance is unknown', async () => {
    balance = null;
    const panel = await openEmpty(articleTarget());
    fireEvent.click(await within(panel).findByRole('button', { name: 'Tip' }));
    const sheet = await screen.findByTestId('subwire-tip-sheet');
    await within(sheet).findByText("Your balance couldn't be read.");
    expect(within(sheet).getByRole('button', { name: 'Send' })).toBeDisabled();
  });

  it('changes nothing on Cancel', async () => {
    const panel = await openEmpty(articleTarget());
    const box = within(panel).getByRole('textbox', { name: 'Comment' });
    fireEvent.change(box, { target: { value: 'Keep me' } });
    fireEvent.click(await within(panel).findByRole('button', { name: 'Tip' }));
    const sheet = await screen.findByTestId('subwire-tip-sheet');
    fireEvent.click(within(sheet).getByRole('button', { name: 'Cancel' }));
    await waitFor(() =>
      expect(screen.queryByTestId('subwire-tip-sheet')).toBeNull()
    );
    expect(box).toHaveValue('Keep me');
    expect(
      request.mock.calls.filter(([p]) => p.action === 'SEND_COIN')
    ).toHaveLength(0);
  });

  it('pays, publishes the tip with its words and shows it as yours at once', async () => {
    const panel = await openEmpty(articleTarget());
    const box = within(panel).getByRole('textbox', { name: 'Comment' });
    fireEvent.change(box, { target: { value: 'Great read' } });
    fireEvent.click(await within(panel).findByRole('button', { name: 'Tip' }));
    const sheet = await screen.findByTestId('subwire-tip-sheet');
    await within(sheet).findByText('You have 100 QORT');
    fireEvent.click(within(sheet).getByRole('button', { name: 'Send' }));

    await within(panel).findByText('Great read', {
      selector: '[data-testid="tqc1-comment"] *',
    });
    expect(box).toHaveValue('');
    expect(screen.queryByTestId('subwire-tip-sheet')).toBeNull();
    const actions = request.mock.calls
      .map(([p]) => p.action)
      .filter((action) => action !== 'SEARCH_QDN_RESOURCES');
    expect(actions.slice(0, 2)).toEqual([
      'SEND_COIN',
      'PUBLISH_MULTIPLE_QDN_RESOURCES',
    ]);
    const badge = within(panel).getByTestId('tqc1-tip-badge');
    expect(badge).toHaveAttribute('data-tip-state', 'own');
  });

  it('offers Publish for words that did not go out, without paying again', async () => {
    publishAnswers = [new Error('User declined request')];
    const panel = await openEmpty(articleTarget());
    fireEvent.change(within(panel).getByRole('textbox', { name: 'Comment' }), {
      target: { value: 'Great read' },
    });
    fireEvent.click(await within(panel).findByRole('button', { name: 'Tip' }));
    const sheet = await screen.findByTestId('subwire-tip-sheet');
    await within(sheet).findByText('You have 100 QORT');
    fireEvent.click(within(sheet).getByRole('button', { name: 'Send' }));

    const row = await within(panel).findByTestId('subwire-own-tip');
    expect(
      within(row).getByText(
        "Your tip was sent. Your comment isn't published yet."
      )
    ).toBeVisible();
    expect(within(row).getByText(/Not shown to others yet/)).toBeVisible();
    fireEvent.click(within(row).getByRole('button', { name: 'Publish' }));

    await waitFor(() =>
      expect(within(panel).queryByTestId('subwire-own-tip')).toBeNull()
    );
    const calls = request.mock.calls.map(([p]) => p.action);
    expect(calls.filter((action) => action === 'SEND_COIN')).toHaveLength(1);
    expect(
      calls.filter((action) => action === 'PUBLISH_MULTIPLE_QDN_RESOURCES')
    ).toHaveLength(2);
  });

  it('finishes a comment whose subject record did not go out', async () => {
    const shown = articleTarget();
    const S = await threadKey(shown.subject);
    publishAnswers = [
      {
        message: 'Some resources could not be published',
        error: {
          unsuccessfulPublishes: [
            {
              identifier: `tqc1-${S}-subject`,
              service: 'COMMENT',
              name: 'Bob',
              reason: 'Failed',
            },
          ],
        },
      },
    ];
    const panel = await openEmpty(shown);
    fireEvent.change(within(panel).getByRole('textbox', { name: 'Comment' }), {
      target: { value: 'Plain words' },
    });
    fireEvent.click(within(panel).getByRole('button', { name: 'Post' }));
    // No error: the comment is out.
    expect(await within(panel).findByText('Plain words')).toBeVisible();
    const finish = await within(panel).findByTestId('tqc1-finish-publishing');
    fireEvent.click(finish);
    await within(panel).findByText('Your comment is fully published.');
    const publishes = request.mock.calls
      .map(([p]) => p)
      .filter((p) => String(p.action).startsWith('PUBLISH'));
    expect(publishes[1]).toMatchObject({
      action: 'PUBLISH_QDN_RESOURCE',
      identifier: `tqc1-${S}-subject`,
      name: 'Bob',
    });
    expect(within(panel).queryByTestId('tqc1-finish-publishing')).toBeNull();
  });
});
