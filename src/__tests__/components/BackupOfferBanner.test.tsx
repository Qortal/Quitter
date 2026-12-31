import { describe, it, expect, vi, beforeEach } from 'vitest';
import {
  act,
  fireEvent,
  render,
  screen,
  waitFor,
} from '@testing-library/react';
import { ThemeProvider, createTheme } from '@mui/material/styles';

vi.mock('qapp-core', () => ({
  useGlobal: vi.fn(),
  showSuccess: vi.fn(),
  showError: vi.fn(),
}));

// The backup's own work is tested in backupSync.test.ts; here, what the
// banner asks of it.
const backupSync = vi.hoisted(() => ({
  saveNow: vi.fn(),
  dismissOffer: vi.fn(),
  restore: vi.fn(),
  stop: vi.fn(),
}));
vi.mock('../../utils/backupSync', () => ({
  createBackupSync: vi.fn(() => backupSync),
}));

vi.mock('../../hooks/usePhoneLayout', () => ({
  usePhoneLayout: vi.fn(() => false),
}));

vi.mock('../../utils/scrollChrome', () => ({
  useScrolledPast: vi.fn(() => false),
}));

vi.mock('../../utils/composerDrafts', () => ({
  readDiscardedDraft: vi.fn(() => null),
  subscribeDiscardedDraft: vi.fn(() => () => undefined),
}));

import { showSuccess, useGlobal } from 'qapp-core';
import { makeGlobalMock } from '../../test/qappCoreMock';
import { createTestStore, jotaiWrapper } from '../../test/jotaiTestHelpers';
import { BackupOfferBanner } from '../../components/BackupOfferBanner';
import { useQdnBackupSync } from '../../hooks/useQdnBackup';
import { usePhoneLayout } from '../../hooks/usePhoneLayout';
import {
  backupOfferAtom,
  backupStatusAtom,
  type BackupOffer,
  type BackupStatus,
} from '../../state/global/backup';
import { arrivalShownAtom } from '../../state/global/notifications';
import { backupOfferText } from '../../utils/backupStatusText';
import { readDiscardedDraft } from '../../utils/composerDrafts';
import { useScrolledPast } from '../../utils/scrollChrome';

const NEW_SETTINGS: BackupOffer = {
  settings: true,
  bookmarks: false,
  first: false,
};

/** The app keeps the backup going; the banner acts on it. */
function BackupHost() {
  useQdnBackupSync();
  return null;
}

function renderBanner(
  offer: BackupOffer | null = NEW_SETTINGS,
  status: BackupStatus = { state: 'pending', at: 300 }
) {
  vi.mocked(useGlobal).mockReturnValue(
    makeGlobalMock() as unknown as ReturnType<typeof useGlobal>
  );
  const store = createTestStore([
    [backupOfferAtom, offer],
    [backupStatusAtom, status],
  ]);
  const Wrapper = jotaiWrapper(store);
  render(
    <Wrapper>
      <ThemeProvider theme={createTheme()}>
        <BackupHost />
        <BackupOfferBanner />
      </ThemeProvider>
    </Wrapper>
  );
  return store;
}

describe('BackupOfferBanner', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    vi.mocked(usePhoneLayout).mockReturnValue(false);
    vi.mocked(useScrolledPast).mockReturnValue(false);
    vi.mocked(readDiscardedDraft).mockReturnValue(null);
  });

  it.each([
    [NEW_SETTINGS, 'Save new settings to QDN?'],
    [
      { settings: false, bookmarks: true, first: false },
      'Save new bookmarks to QDN?',
    ],
    [
      { settings: true, bookmarks: true, first: false },
      'Save new settings and bookmarks to QDN?',
    ],
    [
      { settings: true, bookmarks: true, first: true },
      'Save your settings and bookmarks to QDN?',
    ],
  ])('words the offer %j as "%s"', (offer, text) => {
    expect(backupOfferText(offer)).toBe(text);
  });

  it('offers new settings, and saves them to QDN', async () => {
    backupSync.saveNow.mockResolvedValueOnce(true);
    renderBanner();

    expect(screen.getByTestId('backup-offer')).toHaveTextContent(
      'Save new settings to QDN?'
    );
    fireEvent.click(screen.getByRole('button', { name: 'Save' }));

    expect(backupSync.saveNow).toHaveBeenCalledTimes(1);
    await waitFor(() => {
      expect(showSuccess).toHaveBeenCalledWith('Saved to QDN');
    });
  });

  it('says nothing more when the save is declined in Hub', async () => {
    backupSync.saveNow.mockResolvedValueOnce(false);
    renderBanner();

    fireEvent.click(screen.getByRole('button', { name: 'Save' }));

    await waitFor(() => {
      expect(backupSync.saveNow).toHaveBeenCalledTimes(1);
    });
    expect(showSuccess).not.toHaveBeenCalled();
  });

  it('dismisses the offer', () => {
    renderBanner();

    fireEvent.click(screen.getByRole('button', { name: 'Dismiss' }));

    expect(backupSync.dismissOffer).toHaveBeenCalledTimes(1);
    expect(backupSync.saveNow).not.toHaveBeenCalled();
  });

  it('shows nothing while nothing waits to be saved', () => {
    renderBanner(null, { state: 'saved', at: 300 });

    expect(screen.queryByTestId('backup-offer')).toBeNull();
  });

  it('says when the save is under way', () => {
    renderBanner(NEW_SETTINGS, { state: 'saving', at: 300 });

    expect(screen.getByTestId('backup-offer')).toHaveTextContent(
      'Saving to QDN…'
    );
    expect(screen.getByRole('button', { name: 'Saving…' })).toBeDisabled();
  });

  it('offers to try again after a failed save', () => {
    renderBanner(NEW_SETTINGS, { state: 'failed', at: 300 });

    expect(screen.getByTestId('backup-offer')).toHaveTextContent(
      "Couldn't save to QDN"
    );
    fireEvent.click(screen.getByRole('button', { name: 'Try again' }));

    expect(backupSync.saveNow).toHaveBeenCalledTimes(1);
  });

  it('steps aside while a notification card shares the corner', () => {
    const store = renderBanner();

    act(() => store.set(arrivalShownAtom, true));
    expect(screen.queryByTestId('backup-offer')).toBeNull();

    act(() => store.set(arrivalShownAtom, false));
    expect(screen.getByTestId('backup-offer')).toBeInTheDocument();
  });

  it('steps aside while Undo for a discarded draft is up', () => {
    vi.mocked(readDiscardedDraft).mockReturnValue({
      id: 1,
    } as ReturnType<typeof readDiscardedDraft>);
    renderBanner();

    expect(screen.queryByTestId('backup-offer')).toBeNull();
  });

  it('rises above the scroll-to-top button while it shows', () => {
    vi.mocked(useScrolledPast).mockReturnValue(true);
    renderBanner();

    const banner = screen.getByTestId('backup-offer');
    expect(banner).toHaveAttribute('data-raised');
    expect(banner).not.toHaveAttribute('data-phone');
  });

  it('sits beside the round buttons on a phone', () => {
    vi.mocked(usePhoneLayout).mockReturnValue(true);
    vi.mocked(useScrolledPast).mockReturnValue(true);
    renderBanner();

    const banner = screen.getByTestId('backup-offer');
    expect(banner).toHaveAttribute('data-phone');
    expect(banner).not.toHaveAttribute('data-raised');
  });
});
