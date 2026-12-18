import { beforeEach, describe, expect, it, vi } from 'vitest';
import {
  act,
  fireEvent,
  render,
  screen,
  waitFor,
  within,
} from '@testing-library/react';
import { ThemeProvider, createTheme } from '@mui/material/styles';

vi.mock('qapp-core', () =>
  import('../../test/qappCoreMock').then((m) => m.qappCoreModuleMock())
);

const qortalRequest = vi.fn();
vi.stubGlobal('qortalRequest', qortalRequest);

// Each Rev's picture reads its document; these tests count Hub's prompts.
vi.mock('../../components/revs/RevPoster', () => ({
  RevPoster: () => null,
}));

import { objectToBase64, useGlobal } from 'qapp-core';
import { RevPendingSummary } from '../../components/revs/RevPendingSummary';
import { RevPendingNotice } from '../../components/revs/RevPendingNotice';
import { optimisticLikesAtom } from '../../state/global/likes';
import {
  addRevReactionAtom,
  revPendingAtom,
  revPendingCountAtom,
  revPendingOwnerAtom,
  revPendingStoreAtom,
  revPendingSummaryAtom,
  toggleRevLikeAtom,
} from '../../state/global/revPending';
import { createTestStore, jotaiWrapper } from '../../test/jotaiTestHelpers';
import { makeGlobalMock } from '../../test/qappCoreMock';
import { resetQdnResourceCaches } from '../../utils/qdnResourceSearch';
import { clearErrorLog, getErrorLog } from '../../utils/errorLog';

const ann = { identifier: 'rev-ann', name: 'ann' };
const bob = { identifier: 'rev-bob', name: 'bob' };

function setup(summary: { auto: boolean } | null) {
  vi.mocked(useGlobal).mockReturnValue(
    makeGlobalMock({ authName: 'viewer' }) as unknown as ReturnType<
      typeof useGlobal
    >
  );
  const store = createTestStore([
    [revPendingStoreAtom, {}],
    [revPendingOwnerAtom, 'viewer'],
  ]);
  store.set(toggleRevLikeAtom, { rev: ann, shown: false });
  store.set(toggleRevLikeAtom, { rev: bob, shown: true });
  store.set(addRevReactionAtom, { rev: ann, emoji: '🔥' });
  store.set(revPendingSummaryAtom, summary);
  const Wrapper = jotaiWrapper(store);
  render(
    <Wrapper>
      <ThemeProvider theme={createTheme()}>
        <RevPendingNotice />
        {summary && <RevPendingSummary />}
      </ThemeProvider>
    </Wrapper>
  );
  return store;
}

describe('Rev likes waiting for approval', () => {
  beforeEach(() => {
    localStorage.clear();
    resetQdnResourceCaches();
    qortalRequest.mockReset();
    // Like qapp-core's, which encodes UTF-8 (reactions are emoji).
    vi.mocked(objectToBase64).mockImplementation(async (value: unknown) =>
      btoa(
        String.fromCharCode(...new TextEncoder().encode(JSON.stringify(value)))
      )
    );
  });

  it('asks once for everything right after watching', async () => {
    let approve: (value: unknown) => void = () => undefined;
    qortalRequest.mockImplementation(
      () => new Promise((resolve) => (approve = resolve))
    );
    const store = setup({ auto: true });
    const summary = await screen.findByTestId('rev-pending-summary');
    expect(summary).toHaveTextContent('1 like · 1 unlike · 1 reaction');
    expect(summary).toHaveTextContent('Liked ann’s Rev');
    expect(summary).toHaveTextContent('Unliked bob’s Rev');
    expect(summary).toHaveTextContent('Reacted to ann’s Rev');
    expect(
      await screen.findByText('Approve in Qortal to save them all at once.')
    ).toBeInTheDocument();

    await waitFor(() => expect(qortalRequest).toHaveBeenCalledTimes(1));
    const [request] = qortalRequest.mock.calls[0];
    expect(request.action).toBe('PUBLISH_MULTIPLE_QDN_RESOURCES');
    expect(request.resources).toHaveLength(3);

    await act(async () => approve(true));
    expect(await screen.findByText('Saved')).toBeInTheDocument();
    // The list stays as it was asked for while it says so.
    expect(summary).toHaveTextContent('Liked ann’s Rev');
    expect(store.get(revPendingCountAtom)).toBe(0);
    // Saved likes keep counting before searches catch up.
    expect(store.get(optimisticLikesAtom)['rev-ann']).toMatchObject({
      userName: 'viewer',
      liked: true,
    });
    expect(store.get(optimisticLikesAtom)['rev-bob']?.liked).toBe(false);
    expect(screen.queryByTestId('rev-pending-notice')).toBeNull();
    await waitFor(() => expect(store.get(revPendingSummaryAtom)).toBeNull(), {
      timeout: 3000,
    });
  });

  it('can be hidden while Hub asks, and still saves', async () => {
    let approve: (value: unknown) => void = () => undefined;
    qortalRequest.mockImplementation(
      () => new Promise((resolve) => (approve = resolve))
    );
    const store = setup({ auto: true });
    expect(
      await screen.findByText('Approve in Qortal to save them all at once.')
    ).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Hide' }));
    await waitFor(() => expect(store.get(revPendingSummaryAtom)).toBeNull());

    await act(async () => approve(true));
    await waitFor(() => expect(store.get(revPendingCountAtom)).toBe(0));
  });

  it('closes with Escape while Hub asks', async () => {
    let decline: (error: Error) => void = () => undefined;
    qortalRequest.mockImplementation(
      () => new Promise((_, reject) => (decline = reject))
    );
    const store = setup({ auto: true });
    await screen.findByText('Approve in Qortal to save them all at once.');
    fireEvent.keyDown(screen.getByRole('dialog'), { key: 'Escape' });
    await waitFor(() => expect(store.get(revPendingSummaryAtom)).toBeNull());

    // Declined after all: everything keeps waiting in notifications.
    await act(async () => decline(new Error('User declined request')));
    expect(store.get(revPendingCountAtom)).toBe(3);
  });

  it('keeps everything waiting when it is declined', async () => {
    qortalRequest.mockRejectedValue(new Error('User declined request'));
    const store = setup({ auto: true });
    expect(
      await screen.findByText(
        'Not saved yet. They’ll wait in your notifications.'
      )
    ).toBeInTheDocument();
    expect(store.get(revPendingCountAtom)).toBe(3);
    expect(screen.getByTestId('rev-pending-notice')).toHaveTextContent(
      'Rev likes need your approval'
    );

    qortalRequest.mockResolvedValue(true);
    fireEvent.click(screen.getByRole('button', { name: 'Try again' }));
    expect(await screen.findByText('Saved')).toBeInTheDocument();
    expect(qortalRequest).toHaveBeenCalledTimes(2);
    expect(store.get(revPendingCountAtom)).toBe(0);
  });

  it('says it couldn’t save them when Hub fails, not that it was declined', async () => {
    clearErrorLog();
    qortalRequest.mockRejectedValue(new Error('Failed to publish'));
    const store = setup({ auto: true });

    expect(
      await screen.findByText(
        'Couldn’t save them. They’ll wait in your notifications.'
      )
    ).toBeInTheDocument();
    expect(store.get(revPendingCountAtom)).toBe(3);
    expect(screen.getByRole('button', { name: 'Try again' })).toBeEnabled();
    expect(getErrorLog()).toEqual([
      expect.objectContaining({
        source: 'Rev likes and replies',
        message: 'Failed to publish',
      }),
    ]);
  });

  it('waits for a tap when opened from notifications', async () => {
    qortalRequest.mockResolvedValue(true);
    const store = setup({ auto: false });
    await screen.findByTestId('rev-pending-summary');
    expect(qortalRequest).not.toHaveBeenCalled();

    fireEvent.click(screen.getByRole('button', { name: 'Later' }));
    await waitFor(() => expect(store.get(revPendingSummaryAtom)).toBeNull());
    expect(store.get(revPendingCountAtom)).toBe(3);
  });

  it('shows each Rev’s own like emoji', async () => {
    const store = setup({ auto: false });
    act(() => {
      store.set(toggleRevLikeAtom, {
        rev: { identifier: 'rev-cat', name: 'cat', likeEmoji: '😂' },
        shown: false,
      });
    });
    const summary = await screen.findByTestId('rev-pending-summary');
    const row = within(summary).getByText('cat’s Rev', { exact: false });
    expect(row.closest('li')).toHaveTextContent('😂');
    // The others keep the heart.
    expect(within(summary).getAllByLabelText('Like')).toHaveLength(2);
  });

  it('can discard them all', async () => {
    const store = setup({ auto: false });
    await screen.findByTestId('rev-pending-summary');
    fireEvent.click(screen.getByRole('button', { name: 'Discard' }));
    fireEvent.click(await screen.findByRole('button', { name: 'Discard' }));
    await waitFor(() =>
      expect(store.get(revPendingAtom).reactions).toEqual([])
    );
    expect(store.get(revPendingCountAtom)).toBe(0);
    expect(qortalRequest).not.toHaveBeenCalled();
  });
});

describe('RevPendingNotice', () => {
  beforeEach(() => {
    localStorage.clear();
  });

  it('shows nothing when nothing is waiting', () => {
    vi.mocked(useGlobal).mockReturnValue(
      makeGlobalMock({ authName: 'viewer' }) as unknown as ReturnType<
        typeof useGlobal
      >
    );
    const store = createTestStore([
      [revPendingStoreAtom, {}],
      [revPendingOwnerAtom, 'viewer'],
    ]);
    const Wrapper = jotaiWrapper(store);
    render(
      <Wrapper>
        <RevPendingNotice />
      </Wrapper>
    );
    expect(screen.queryByTestId('rev-pending-notice')).toBeNull();
  });

  it('opens the list, or asks straight away with Approve', () => {
    const store = setup(null);
    const onOpen = vi.fn();
    const notice = screen.getByTestId('rev-pending-notice');
    expect(notice).toHaveTextContent('Rev likes need your approval');
    expect(notice).toHaveTextContent('1 like · 1 unlike · 1 reaction');

    fireEvent.click(screen.getByRole('button', { name: /Rev likes need/ }));
    expect(store.get(revPendingSummaryAtom)).toEqual({ auto: false });

    store.set(revPendingSummaryAtom, null);
    fireEvent.click(screen.getByRole('button', { name: 'Approve' }));
    expect(store.get(revPendingSummaryAtom)).toEqual({ auto: true });
    expect(onOpen).not.toHaveBeenCalled();
  });
});
