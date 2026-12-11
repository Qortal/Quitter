import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { ThemeProvider, createTheme } from '@mui/material/styles';

const showError = vi.hoisted(() => vi.fn());
const showSuccess = vi.hoisted(() => vi.fn());

vi.mock('qapp-core', () => ({
  useGlobal: () => ({ auth: { name: 'Carol' } }),
  showError,
  showSuccess,
  hashWordWithoutPublicSalt: async () => 'ggyhmFrFgwxipY1YMKUd',
  objectToBase64: async (value: unknown) => btoa(JSON.stringify(value)),
}));

import { QTubeReactions } from '../../components/qtube/QTubeReactions';
import { createTestStore, jotaiWrapper } from '../../test/jotaiTestHelpers';
import { UNFINISHED_QTUBE_SUPER_LIKES_KEY } from '../../state/global/superLikes';
import { forgetQTubeVideoStats } from '../../utils/qtubeStats';

const VIDEO = 'qtube_vid_the-gentlemen_j8rWjB_metadata';
const SIG =
  '3Xod1QPKeL41ZzsnS6PtszrdN7UdMJNFE9KN8prqTSn19gzjuqqZLWWbiarsgwj5zeWUk6r2xdBCU8cuqrJXWxJg';

const qortalRequest = vi.fn();
const actions = () =>
  qortalRequest.mock.calls.map(([request]) => request.action as string);

function renderReactions() {
  const Wrapper = jotaiWrapper(createTestStore());
  return render(
    <Wrapper>
      <ThemeProvider theme={createTheme()}>
        <QTubeReactions
          channel="Stonecrow"
          metadataIdentifier={VIDEO}
          title="The Gentlemen"
          visible
        />
      </ThemeProvider>
    </Wrapper>
  );
}

async function openSuperLike() {
  const pill = await screen.findByRole('button', {
    name: /^SuperLike on Q-Tube/,
  });
  fireEvent.click(pill);
  return screen.findByRole('dialog');
}

beforeEach(() => {
  localStorage.clear();
  forgetQTubeVideoStats('Stonecrow', VIDEO);
  qortalRequest.mockReset();
  showError.mockClear();
  showSuccess.mockClear();
  vi.stubGlobal('qortalRequest', qortalRequest);
  vi.stubGlobal(
    'fetch',
    vi.fn(async (url: string) =>
      url === '/names/Stonecrow'
        ? new Response(JSON.stringify({ owner: 'QOwner' }))
        : new Response('[]')
    )
  );
});

afterEach(() => {
  vi.unstubAllGlobals();
});

describe('Q-Tube SuperLike from Torq', () => {
  it('keeps a payment whose SuperLike was declined, and after a reload only finishes it', async () => {
    qortalRequest.mockImplementation(async (request: { action: string }) => {
      if (request.action === 'SEND_COIN') return { signature: SIG };
      throw new Error('User declined request');
    });
    const first = renderReactions();
    await openSuperLike();
    fireEvent.click(screen.getByRole('button', { name: '5' }));
    fireEvent.change(screen.getByLabelText('Message (optional)'), {
      target: { value: 'Brilliant' },
    });
    fireEvent.click(screen.getByRole('button', { name: 'Send 5 QORT' }));

    await waitFor(() =>
      expect(showError).toHaveBeenCalledWith(
        expect.stringContaining('The QORT reached Stonecrow')
      )
    );
    expect(actions()).toEqual(['SEND_COIN', 'PUBLISH_QDN_RESOURCE']);
    const kept = Object.values(
      JSON.parse(localStorage.getItem(UNFINISHED_QTUBE_SUPER_LIKES_KEY) || '{}')
    );
    expect(kept).toEqual([
      expect.objectContaining({
        signature: SIG,
        amount: 5,
        comment: 'Brilliant',
        metadataIdentifier: VIDEO,
        channel: 'Stonecrow',
        viewer: 'Carol',
      }),
    ]);
    first.unmount();

    // A new page: the dialog only offers to finish, with that payment.
    qortalRequest.mockReset();
    qortalRequest.mockResolvedValue(true);
    renderReactions();
    const dialog = await openSuperLike();
    expect(dialog).toHaveTextContent('Your 5 QORT reached Stonecrow');
    expect(screen.getByLabelText('Message (optional)')).toHaveValue(
      'Brilliant'
    );
    expect(screen.getByRole('button', { name: '25' })).toBeDisabled();
    fireEvent.click(screen.getByRole('button', { name: 'Finish SuperLike' }));

    await waitFor(() =>
      expect(showSuccess).toHaveBeenCalledWith('SuperLike sent to Stonecrow')
    );
    expect(actions()).toEqual(['PUBLISH_QDN_RESOURCE']);
    expect(qortalRequest.mock.calls[0][0].description).toBe(
      `**sig:${SIG};FOR096:Stonecrow_qtube_sl;nm:Stonecrow**`
    );
    expect(
      JSON.parse(localStorage.getItem(UNFINISHED_QTUBE_SUPER_LIKES_KEY) || '{}')
    ).toEqual({});
  });

  it('says when the 3 minutes have passed, and still never pays by itself', async () => {
    localStorage.setItem(
      UNFINISHED_QTUBE_SUPER_LIKES_KEY,
      JSON.stringify({
        [`carol|stonecrow|${VIDEO}`]: {
          viewer: 'Carol',
          channel: 'Stonecrow',
          metadataIdentifier: VIDEO,
          signature: SIG,
          amount: 10,
          comment: '',
          paidAt: Date.now() - 4 * 60_000,
        },
      })
    );
    qortalRequest.mockResolvedValue(true);
    renderReactions();
    const dialog = await openSuperLike();
    expect(dialog).toHaveTextContent('won’t count any more');
    expect(dialog).toHaveTextContent('nothing is paid again');
    fireEvent.click(screen.getByRole('button', { name: 'Finish SuperLike' }));
    await waitFor(() => expect(actions()).toEqual(['PUBLISH_QDN_RESOURCE']));
  });

  it('forgets a late payment only when asked, and then offers a new SuperLike', async () => {
    localStorage.setItem(
      UNFINISHED_QTUBE_SUPER_LIKES_KEY,
      JSON.stringify({
        [`carol|stonecrow|${VIDEO}`]: {
          viewer: 'Carol',
          channel: 'Stonecrow',
          metadataIdentifier: VIDEO,
          signature: SIG,
          amount: 10,
          comment: '',
          paidAt: Date.now() - 4 * 60_000,
        },
      })
    );
    renderReactions();
    await openSuperLike();
    fireEvent.click(
      screen.getByRole('button', {
        name: 'Forget that payment and start a new SuperLike',
      })
    );
    expect(
      await screen.findByRole('button', { name: 'Send 1 QORT' })
    ).toBeInTheDocument();
    expect(qortalRequest).not.toHaveBeenCalled();
  });
});
