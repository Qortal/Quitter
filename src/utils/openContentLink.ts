import { showSuccess } from 'qapp-core';
import { copyToClipboard } from './clipboard';
import {
  claimCopiedWebLink,
  releaseCopiedWebLink,
  showCopiedWebLink,
} from './copiedLinkNotice';
import { fetchGroupInfo, rememberJoinedGroup } from './groupMetadata';
import { openableQortalLink } from './qortalAppLinks';
import { parseGroupJoinLink } from './qortalGroupLinks';
import { showFailure } from './showFailure';

declare const qortalRequest: (params: {
  action: string;
  qortalLink?: string;
  groupId?: number;
}) => Promise<unknown>;

/**
 * Hub rejects `use-` links in OPEN_NEW_TAB. An app or site shared as an
 * embed opens without that prefix.
 */
function tabLink(url: string): string {
  return openableQortalLink(
    url.replace(/^qortal:\/\/use-embed\/(?=(?:APP|WEBSITE)\/)/i, 'qortal://')
  );
}

async function joinGroup(groupId: number, address?: string) {
  try {
    await qortalRequest({ action: 'JOIN_GROUP', groupId });
    rememberJoinedGroup(address, groupId);
    const group = await fetchGroupInfo(groupId).catch(() => null);
    showSuccess(
      group
        ? group.isOpen
          ? `Joined ${group.groupName}`
          : `Applied to ${group.groupName}`
        : 'Join request sent'
    );
  } catch (error) {
    showFailure(error, "Couldn't join that group. Try again.", 'Join group');
  }
}

async function openInNewTab(url: string) {
  try {
    await qortalRequest({ action: 'OPEN_NEW_TAB', qortalLink: tabLink(url) });
  } catch (error) {
    showFailure(error, "Couldn't open that link. Try again.", 'Open link');
  }
}

/** Hub does not let a Q-App open web pages, so web links are copied. */
async function copyWebLink(url: string) {
  if (!claimCopiedWebLink(url)) return;
  try {
    await copyToClipboard(url);
    showCopiedWebLink('Link copied. Open it in a web browser.');
  } catch (error) {
    releaseCopiedWebLink();
    showFailure(error, "Couldn't copy the link. Try again.", 'Copy link');
  }
}

/**
 * Follow a link from an article or card the way Hub would: a group
 * invitation asks to join, a Qortal link opens in a new tab, and a web link
 * is copied.
 */
export async function openContentLink(url: string, address?: string) {
  const link = String(url || '').trim();
  if (!link) return;
  const join = parseGroupJoinLink(link);
  if (join) return joinGroup(join.groupId, address);
  if (/^qortal:\/\//i.test(link)) return openInNewTab(link);
  return copyWebLink(link);
}
