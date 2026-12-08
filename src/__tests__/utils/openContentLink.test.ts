import { describe, it, expect, vi, beforeEach } from 'vitest';
import { releaseCopiedWebLink } from '../../utils/copiedLinkNotice';

const showSuccess = vi.fn();
const showError = vi.fn();
const copyToClipboard = vi.fn();
const fetchGroupInfo = vi.fn();
const rememberJoinedGroup = vi.fn();

vi.mock('qapp-core', () => ({
  showSuccess: (...args: unknown[]) => showSuccess(...args),
  showError: (...args: unknown[]) => showError(...args),
}));

vi.mock('../../utils/clipboard', () => ({
  copyToClipboard: (...args: unknown[]) => copyToClipboard(...args),
}));

vi.mock('../../utils/groupMetadata', () => ({
  fetchGroupInfo: (...args: unknown[]) => fetchGroupInfo(...args),
  rememberJoinedGroup: (...args: unknown[]) => rememberJoinedGroup(...args),
}));

import { openContentLink } from '../../utils/openContentLink';

const qortalRequest = vi.fn();

describe('openContentLink', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    releaseCopiedWebLink();
    qortalRequest.mockResolvedValue(true);
    copyToClipboard.mockResolvedValue(undefined);
    fetchGroupInfo.mockResolvedValue({ groupName: 'Torq Club', isOpen: true });
    (globalThis as { qortalRequest?: typeof qortalRequest }).qortalRequest =
      qortalRequest;
  });

  it('asks Hub to join the group of an invitation link', async () => {
    await openContentLink(
      'qortal://use-group/action-join/groupid-820',
      'Qaddress'
    );
    expect(qortalRequest).toHaveBeenCalledWith({
      action: 'JOIN_GROUP',
      groupId: 820,
    });
    expect(qortalRequest).not.toHaveBeenCalledWith(
      expect.objectContaining({ action: 'OPEN_NEW_TAB' })
    );
    expect(rememberJoinedGroup).toHaveBeenCalledWith('Qaddress', 820);
    expect(showSuccess).toHaveBeenCalledWith('Joined Torq Club');
  });

  it('says a closed group was applied to', async () => {
    fetchGroupInfo.mockResolvedValue({ groupName: 'Inner', isOpen: false });
    await openContentLink('qortal://use-group/action-join/groupid-9');
    expect(showSuccess).toHaveBeenCalledWith('Applied to Inner');
  });

  it('says a join failed, in its own words', async () => {
    qortalRequest.mockRejectedValue(new Error('Insufficient balance'));
    await openContentLink('qortal://use-group/action-join/groupid-9');
    expect(showError).toHaveBeenCalledWith(
      "Couldn't join that group. Try again."
    );
    expect(rememberJoinedGroup).not.toHaveBeenCalled();
  });

  it('stays quiet when the join is declined in Hub', async () => {
    qortalRequest.mockRejectedValue(new Error('User declined request'));
    await openContentLink('qortal://use-group/action-join/groupid-9');
    expect(showError).not.toHaveBeenCalled();
    expect(rememberJoinedGroup).not.toHaveBeenCalled();
  });

  it.each([
    ['qortal://APP/Q-Blog/alice/notes/1', 'qortal://APP/Q-Blog/alice/notes/1'],
    ['qortal://use-embed/APP/SubWire/x', 'qortal://APP/SubWire/x'],
    ['qortal://Alice', 'qortal://WEBSITE/Alice'],
  ])('opens %s in a new Hub tab', async (url, opened) => {
    await openContentLink(url);
    expect(qortalRequest).toHaveBeenCalledWith({
      action: 'OPEN_NEW_TAB',
      qortalLink: opened,
    });
  });

  it('copies a web link, since Hub cannot open it', async () => {
    await openContentLink('https://qortal.org');
    expect(copyToClipboard).toHaveBeenCalledWith('https://qortal.org');
    expect(qortalRequest).not.toHaveBeenCalled();
    expect(showSuccess).toHaveBeenCalledWith(
      'Link copied. Open it in a web browser.'
    );
  });
});
