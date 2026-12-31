import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, fireEvent, render, screen } from '@testing-library/react';

vi.mock('qapp-core', () => ({
  EnumCollisionStrength: { HIGH: 'HIGH' },
  objectToBase64: vi.fn(),
  useGlobal: vi.fn(() => ({ auth: { name: 'viewer' } })),
}));

vi.mock('../../hooks/useFollowingListDB', () => ({
  useFollowedNamesDB: () => async () => [],
}));

vi.mock('../../hooks/useMentionSearch', () => ({
  useMentionSearch: () => ({
    suggestions: [],
    isSearching: false,
    search: () => undefined,
  }),
}));

vi.mock('../../hooks/useLinkPreview', () => ({
  useLinkPreview: (url: string) => ({ kind: 'Q-App', title: url }),
}));

vi.mock('../../utils/revPostCard', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../../utils/revPostCard')>()),
  loadRevPostCard: vi.fn(),
  peekRevPostCard: vi.fn(() => null),
}));

import { RevLinkPicker } from '../../components/revs/RevStickerTools';
import type { RevPostSnapshot } from '../../utils/revLayers';
import { loadRevPostCard } from '../../utils/revPostCard';

const postUrl = 'qortal://APP/Torq/post/bob/post-1';
const snapshot: RevPostSnapshot = {
  name: 'bob',
  text: 'Morning on Qortal',
  at: 1_760_000_000_000,
};

function deferred<T>() {
  let resolve!: (value: T) => void;
  const promise = new Promise<T>((done) => {
    resolve = done;
  });
  return { promise, resolve };
}

function openPicker() {
  const onPick = vi.fn();
  render(<RevLinkPicker onPick={onPick} onClose={vi.fn()} />);
  return onPick;
}

function type(value: string) {
  fireEvent.change(screen.getByLabelText('Link address'), {
    target: { value },
  });
}

/** Lets the lookup delay pass and any settled loads land. */
async function wait(ms: number) {
  await act(async () => {
    vi.advanceTimersByTime(ms);
  });
}

describe('RevLinkPicker', () => {
  beforeEach(() => {
    vi.useFakeTimers();
    vi.mocked(loadRevPostCard).mockReset();
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  it('adds any other link as it is', () => {
    const onPick = openPicker();
    type('qortal://APP/Q-Share');
    expect(screen.getByText('Q-App')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Add' }));
    expect(onPick.mock.calls).toEqual([['qortal://APP/Q-Share']]);
    expect(loadRevPostCard).not.toHaveBeenCalled();
  });

  it('previews a Torq post as a glass card, then adds it with its card', async () => {
    const pending = deferred<RevPostSnapshot | null>();
    vi.mocked(loadRevPostCard).mockReturnValue(pending.promise);
    const onPick = openPicker();
    type(postUrl);

    expect(
      screen.getByText('Torq post', { selector: 'strong' })
    ).toBeInTheDocument();
    expect(screen.getByRole('status', { name: 'Loading post' })).toBeVisible();
    // Looked up once typing stops.
    expect(loadRevPostCard).not.toHaveBeenCalled();
    await wait(400);
    expect(loadRevPostCard).toHaveBeenCalledWith(postUrl);

    await act(async () => pending.resolve(snapshot));
    expect(screen.getByText('Morning on Qortal')).toBeInTheDocument();
    expect(document.querySelector('[data-post-card="glass"]')).not.toBeNull();

    fireEvent.click(screen.getByRole('button', { name: 'Add' }));
    await act(async () => undefined);
    expect(onPick).toHaveBeenCalledWith(postUrl, snapshot);
  });

  it('waits for the card when Add comes first', async () => {
    const pending = deferred<RevPostSnapshot | null>();
    vi.mocked(loadRevPostCard).mockReturnValue(pending.promise);
    const onPick = openPicker();
    type(postUrl);

    fireEvent.keyDown(screen.getByLabelText('Link address'), { key: 'Enter' });
    expect(screen.getByRole('button', { name: 'Adding…' })).toBeDisabled();
    expect(onPick).not.toHaveBeenCalled();

    await act(async () => pending.resolve(snapshot));
    expect(onPick).toHaveBeenCalledWith(postUrl, snapshot);
  });

  it('adds nothing when closed while Add waits', async () => {
    const pending = deferred<RevPostSnapshot | null>();
    vi.mocked(loadRevPostCard).mockReturnValue(pending.promise);
    const onPick = vi.fn();
    const { unmount } = render(
      <RevLinkPicker onPick={onPick} onClose={vi.fn()} />
    );
    type(postUrl);
    fireEvent.click(screen.getByRole('button', { name: 'Add' }));
    unmount();

    await act(async () => pending.resolve(snapshot));
    expect(onPick).not.toHaveBeenCalled();
  });

  it('adds the bare link when the card takes too long', async () => {
    vi.mocked(loadRevPostCard).mockReturnValue(new Promise(() => undefined));
    const onPick = openPicker();
    type(postUrl);
    fireEvent.click(screen.getByRole('button', { name: 'Add' }));

    await wait(5000);
    expect(onPick).not.toHaveBeenCalled();
    await wait(1000);
    expect(onPick).toHaveBeenCalledWith(postUrl, undefined);
  });

  it('says so when the post cannot be loaded, and adds the link anyway', async () => {
    vi.mocked(loadRevPostCard).mockResolvedValue(null);
    const onPick = openPicker();
    type(postUrl);
    await wait(400);

    expect(screen.getByText(/Couldn't load it right now/)).toBeInTheDocument();
    expect(screen.getByText('A post by bob')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Add' }));
    await act(async () => undefined);
    expect(onPick).toHaveBeenCalledWith(postUrl, undefined);
  });

  it('knows a link to a reply', () => {
    vi.mocked(loadRevPostCard).mockReturnValue(new Promise(() => undefined));
    openPicker();
    type(`${postUrl}/reply/reply-9`);
    expect(
      screen.getByText('Torq reply', { selector: 'strong' })
    ).toBeInTheDocument();
  });
});
