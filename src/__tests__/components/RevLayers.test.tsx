import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  act,
  fireEvent,
  render,
  screen,
  waitFor,
} from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { createTestStore, jotaiWrapper } from '../../test/jotaiTestHelpers';

vi.mock('qapp-core', () => ({ showError: vi.fn() }));

vi.mock('../../components/revs/revChunks', () => ({
  loadRevViewer: vi.fn(),
  loadRevEditor: vi.fn(),
  loadedRevViewer: vi.fn(),
  loadedRevEditor: vi.fn(),
  preloadRevViewer: vi.fn(),
  preloadRevEditor: vi.fn(),
}));

/** A fresh module graph, so each test starts with unloaded lazy parts. */
async function setup(name: string | null = 'alice', revsHidden = false) {
  vi.resetModules();
  const { RevLayers } = await import('../../components/RevLayers');
  const revs = await import('../../state/global/revs');
  const chunks = await import('../../components/revs/revChunks');
  const { revsHiddenAtom } = await import('../../state/global/settings');
  const { showError } = await import('qapp-core');
  const store = createTestStore([[revsHiddenAtom, revsHidden]]);
  const Store = jotaiWrapper(store);
  render(
    <MemoryRouter>
      <Store>
        <RevLayers name={name} />
      </Store>
    </MemoryRouter>
  );
  const openViewer = () =>
    act(() => {
      store.set(revs.revViewerAtom, {
        people: [{ name: 'bob', revs: [] }],
      });
    });
  return { store, revs, chunks, openViewer, showError: vi.mocked(showError) };
}

function broken(message: string) {
  return () => {
    throw new Error(message);
  };
}

describe('RevLayers', () => {
  afterEach(() => {
    vi.useRealTimers();
    vi.restoreAllMocks();
  });

  it('covers the screen with a spinner while the viewer file loads', async () => {
    const { chunks, openViewer } = await setup();
    vi.mocked(chunks.loadRevViewer).mockReturnValue(new Promise(() => {}));

    openViewer();

    const waiting = screen.getByTestId('rev-viewer-loading');
    expect(waiting).toHaveStyle({ position: 'fixed', background: '#000' });
    expect(waiting).toContainElement(screen.getByRole('progressbar'));
  });

  it('closes a viewer that breaks, so the next tap can open it', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => {});
    const { store, revs, chunks, openViewer, showError } = await setup();
    vi.mocked(chunks.loadRevViewer).mockResolvedValue({
      RevViewer: broken('boom'),
    } as never);

    openViewer();

    await waitFor(() => expect(store.get(revs.revViewerAtom)).toBeNull());
    expect(screen.queryByRole('alert')).toBeNull();
    expect(showError).toHaveBeenCalledWith(
      'Something went wrong. Try opening the Rev again.'
    );
  });

  it('closes an editor that breaks, and says the draft is kept', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => {});
    const { store, revs, chunks, showError } = await setup();
    vi.mocked(chunks.loadRevEditor).mockResolvedValue({
      RevEditor: broken('boom'),
    } as never);

    act(() => store.set(revs.revEditorOpenAtom, true));

    await waitFor(() => expect(store.get(revs.revEditorOpenAtom)).toBe(false));
    expect(showError).toHaveBeenCalledWith(
      'Something went wrong. Your draft is kept.'
    );
  });

  it('keeps the notice for a viewer from an older Torq until it is closed', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => {});
    const { store, revs, chunks, openViewer } = await setup();
    vi.mocked(chunks.loadRevViewer).mockRejectedValue(
      new TypeError(
        'Failed to fetch dynamically imported module: /assets/RevViewer-old.js'
      )
    );

    openViewer();

    expect(await screen.findByRole('alert')).toHaveTextContent(
      'Torq was updated'
    );
    expect(store.get(revs.revViewerAtom)).not.toBeNull();

    fireEvent.click(screen.getByLabelText('Dismiss'));
    expect(store.get(revs.revViewerAtom)).toBeNull();
    expect(screen.queryByRole('alert')).toBeNull();
  });

  it('loads the viewer and editor once Torq has settled, given a name', async () => {
    vi.useFakeTimers();
    const { chunks } = await setup();
    act(() => vi.advanceTimersByTime(2000));
    expect(chunks.preloadRevViewer).not.toHaveBeenCalled();

    act(() => vi.advanceTimersByTime(1000));
    expect(chunks.preloadRevViewer).toHaveBeenCalledTimes(1);
    expect(chunks.preloadRevEditor).toHaveBeenCalledTimes(1);
  });

  it('opens a viewer loaded ahead at once, with no loading cover', async () => {
    const { chunks, openViewer } = await setup();
    // Loaded early, by the idle preload or a finger on a Rev.
    vi.mocked(chunks.loadedRevViewer).mockReturnValue({
      RevViewer: () => <div data-testid="rev-viewer" />,
    } as never);

    // A plain act does not wait for promises: a viewer that suspended
    // would still show its cover here, and React holds that 300ms.
    openViewer();
    expect(screen.queryByTestId('rev-viewer-loading')).toBeNull();
    expect(screen.getByTestId('rev-viewer')).toBeInTheDocument();
    expect(chunks.loadRevViewer).not.toHaveBeenCalled();
  });

  it('loads nothing ahead without a name, since Revs need one', async () => {
    vi.useFakeTimers();
    const { chunks } = await setup(null);
    act(() => vi.advanceTimersByTime(10_000));
    expect(chunks.preloadRevViewer).not.toHaveBeenCalled();
  });

  it('loads nothing ahead while Revs are turned off', async () => {
    vi.useFakeTimers();
    const { chunks } = await setup('alice', true);
    act(() => vi.advanceTimersByTime(10_000));
    expect(chunks.preloadRevViewer).not.toHaveBeenCalled();
    expect(chunks.preloadRevEditor).not.toHaveBeenCalled();
  });
});
