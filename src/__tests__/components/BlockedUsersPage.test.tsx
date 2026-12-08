import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { ThemeProvider, createTheme } from '@mui/material/styles';
import { getDefaultStore } from 'jotai';
import { showError, showSuccess } from 'qapp-core';
import { BlockedUsersPage } from '../../components/BlockedUsersPage';
import {
  blockedNamesAtom,
  hasFetchedBlockedNamesAtom,
} from '../../state/global/blockedNames';
import { clearErrorLog, getErrorLog } from '../../utils/errorLog';

const qapp = vi.hoisted(() => ({
  removeFromBlockedList: vi.fn(),
  deleteList: vi.fn(),
}));

vi.mock('qapp-core', () => ({
  useGlobal: () => ({
    auth: { name: 'me' },
    lists: { deleteList: qapp.deleteList },
  }),
  useBlockedNames: () => ({
    addToBlockedList: vi.fn(),
    removeFromBlockedList: qapp.removeFromBlockedList,
  }),
  showError: vi.fn(),
  showSuccess: vi.fn(),
}));

function blockNames(...names: string[]) {
  getDefaultStore().set(blockedNamesAtom, new Set(names));
}

function renderPage() {
  render(
    <ThemeProvider theme={createTheme()}>
      <BlockedUsersPage />
    </ThemeProvider>
  );
}

/** The row's own Unblock: the header's stays disabled with nothing chosen. */
function rowUnblockButton() {
  const enabled = screen
    .getAllByRole('button', { name: 'Unblock' })
    .filter((button) => !(button as HTMLButtonElement).disabled);
  expect(enabled).toHaveLength(1);
  return enabled[0];
}

beforeEach(() => {
  getDefaultStore().set(hasFetchedBlockedNamesAtom, true);
});

afterEach(() => {
  blockNames();
  getDefaultStore().set(hasFetchedBlockedNamesAtom, false);
  qapp.removeFromBlockedList.mockReset();
  qapp.deleteList.mockReset();
  vi.mocked(showError).mockClear();
  vi.mocked(showSuccess).mockClear();
  localStorage.removeItem('torq-blocked-names');
  clearErrorLog();
});

describe('Blocked users page', () => {
  it('takes the people it unblocked off the list and says so', async () => {
    blockNames('alice', 'carol', 'dave');
    qapp.removeFromBlockedList.mockResolvedValue(true);
    renderPage();

    fireEvent.click(screen.getByRole('checkbox', { name: 'Select alice' }));
    fireEvent.click(screen.getByRole('checkbox', { name: 'Select carol' }));
    fireEvent.click(screen.getByRole('button', { name: 'Unblock (2)' }));

    await waitFor(() => expect(screen.queryByText('@alice')).toBeNull());
    expect(screen.queryByText('@carol')).toBeNull();
    expect(screen.getByText('@dave')).toBeInTheDocument();
    expect(screen.getByText('1 user blocked')).toBeInTheDocument();
    expect(qapp.removeFromBlockedList).toHaveBeenCalledWith(['alice', 'carol']);
    expect(showSuccess).toHaveBeenCalledWith('Unblocked 2 people');
    expect(qapp.deleteList).toHaveBeenCalled();
    expect(
      JSON.parse(localStorage.getItem('torq-blocked-names') ?? '[]')
    ).toEqual(['dave']);
  });

  it('unblocks one person from their row', async () => {
    blockNames('alice');
    qapp.removeFromBlockedList.mockResolvedValue(true);
    renderPage();

    fireEvent.click(rowUnblockButton());

    await waitFor(() =>
      expect(screen.getByText('No Blocked Users')).toBeInTheDocument()
    );
    expect(showSuccess).toHaveBeenCalledWith('Unblocked alice');
  });

  it("keeps them listed and says so when Hub couldn't unblock them", async () => {
    blockNames('alice');
    qapp.removeFromBlockedList.mockRejectedValue(
      new Error('Unable to remove blocked names')
    );
    renderPage();

    fireEvent.click(rowUnblockButton());

    await waitFor(() =>
      expect(showError).toHaveBeenCalledWith(
        "Couldn't unblock alice. Try again."
      )
    );
    expect(screen.getByText('@alice')).toBeInTheDocument();
    expect(showSuccess).not.toHaveBeenCalled();
    expect(getErrorLog()).toEqual([
      expect.objectContaining({ source: 'Unblock' }),
    ]);
  });

  it('says nothing when the request is declined in Hub', async () => {
    blockNames('alice');
    qapp.removeFromBlockedList.mockRejectedValue(
      new Error('User declined request')
    );
    renderPage();

    fireEvent.click(rowUnblockButton());
    expect(screen.getByText('Unblocking...')).toBeInTheDocument();

    await waitFor(() => expect(screen.queryByText('Unblocking...')).toBeNull());
    expect(screen.getByText('@alice')).toBeInTheDocument();
    expect(showError).not.toHaveBeenCalled();
    expect(showSuccess).not.toHaveBeenCalled();
  });
});
