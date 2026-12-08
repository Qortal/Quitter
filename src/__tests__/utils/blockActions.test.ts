import { afterEach, describe, expect, it, vi } from 'vitest';
import { getDefaultStore } from 'jotai';
import { showError, showSuccess } from 'qapp-core';
import { changeBlock } from '../../utils/blockActions';
import { blockedNamesAtom } from '../../state/global/blockedNames';
import { clearErrorLog, getErrorLog } from '../../utils/errorLog';

vi.mock('qapp-core', () => ({
  showError: vi.fn(),
  showSuccess: vi.fn(),
}));

afterEach(() => {
  getDefaultStore().set(blockedNamesAtom, new Set());
  vi.mocked(showError).mockClear();
  vi.mocked(showSuccess).mockClear();
  localStorage.removeItem('torq-blocked-names');
  clearErrorLog();
});

describe('changeBlock', () => {
  it('blocks, keeps the name in the block list at once and says so', async () => {
    const request = vi.fn().mockResolvedValue(true);

    await expect(changeBlock(['alice'], true, request)).resolves.toBe(true);

    expect(request).toHaveBeenCalledWith(['alice']);
    expect(getDefaultStore().get(blockedNamesAtom)).toEqual(new Set(['alice']));
    expect(
      JSON.parse(localStorage.getItem('torq-blocked-names') ?? '[]')
    ).toEqual(['alice']);
    expect(showSuccess).toHaveBeenCalledWith('Blocked alice');
  });

  it("says it couldn't block, logs why, and changes nothing", async () => {
    const request = vi
      .fn()
      .mockRejectedValue(new Error('Unable to block names'));

    await expect(changeBlock(['alice'], true, request)).resolves.toBe(false);

    expect(getDefaultStore().get(blockedNamesAtom).size).toBe(0);
    expect(showError).toHaveBeenCalledWith("Couldn't block alice. Try again.");
    expect(showSuccess).not.toHaveBeenCalled();
    expect(getErrorLog()).toEqual([
      expect.objectContaining({
        source: 'Block',
        message: 'Unable to block names',
      }),
    ]);
  });

  it('counts the people when it unblocks several', async () => {
    getDefaultStore().set(blockedNamesAtom, new Set(['alice', 'bob', 'carol']));
    const request = vi.fn().mockResolvedValue(true);

    await changeBlock(['alice', 'bob'], false, request);

    expect(getDefaultStore().get(blockedNamesAtom)).toEqual(new Set(['carol']));
    expect(showSuccess).toHaveBeenCalledWith('Unblocked 2 people');
  });

  it('asks Hub nothing when there is nobody to change', async () => {
    const request = vi.fn();

    await expect(changeBlock([], false, request)).resolves.toBe(false);

    expect(request).not.toHaveBeenCalled();
    expect(showSuccess).not.toHaveBeenCalled();
  });
});
