import { afterEach, describe, expect, it } from 'vitest';
import { getDefaultStore } from 'jotai';
import {
  blockedNamesAtom,
  hasFetchedBlockedNamesAtom,
} from '../../state/global/blockedNames';
import {
  blockedResourceResponse,
  rememberBlockedNames,
  restoreBlockedNames,
} from '../../utils/blockedNames';

describe('blocked resource guard', () => {
  afterEach(() => {
    const store = getDefaultStore();
    store.set(blockedNamesAtom, new Set());
    store.set(hasFetchedBlockedNamesAtom, false);
  });

  it('answers a blocked name search without asking Core', async () => {
    rememberBlockedNames(['spammer']);
    const response = blockedResourceResponse(
      '/arbitrary/resources/search?service=DOCUMENT&name=spammer&identifier=post&excludeblocked=true'
    );
    expect(response).not.toBeNull();
    await expect(response?.json()).resolves.toEqual([]);
  });

  it('answers a blocked name body without asking Core', async () => {
    rememberBlockedNames(['spammer']);
    const response = blockedResourceResponse(
      '/arbitrary/DOCUMENT/spammer/post-1'
    );
    expect(response?.status).toBe(200);
    await expect(response?.json()).resolves.toEqual({ text: '' });
  });

  it('leaves everyone else on the normal fetch path', () => {
    rememberBlockedNames(['spammer']);
    expect(
      blockedResourceResponse('/arbitrary/DOCUMENT/alice/post-1')
    ).toBeNull();
    expect(
      blockedResourceResponse('/arbitrary/resources/search?name=alice')
    ).toBeNull();
  });

  it('keeps the list it was given for the next launch', () => {
    rememberBlockedNames(['spammer', 'bot']);
    expect(JSON.parse(localStorage.getItem('torq-blocked-names')!)).toEqual([
      'spammer',
      'bot',
    ]);
  });

  it('starts the next launch from that list, still to be fetched', () => {
    localStorage.setItem('torq-blocked-names', JSON.stringify(['spammer', 7]));
    restoreBlockedNames();
    const store = getDefaultStore();
    expect(store.get(blockedNamesAtom)).toEqual(new Set(['spammer']));
    expect(store.get(hasFetchedBlockedNamesAtom)).toBe(false);
    // Guarded from the first render.
    expect(
      blockedResourceResponse('/arbitrary/DOCUMENT/spammer/post-1')
    ).not.toBeNull();
  });

  it('leaves a list already fetched alone, and ignores a damaged entry', () => {
    rememberBlockedNames(['fresh']);
    localStorage.setItem('torq-blocked-names', JSON.stringify(['stale']));
    restoreBlockedNames();
    expect(getDefaultStore().get(blockedNamesAtom)).toEqual(new Set(['fresh']));

    getDefaultStore().set(hasFetchedBlockedNamesAtom, false);
    getDefaultStore().set(blockedNamesAtom, new Set());
    localStorage.setItem('torq-blocked-names', '{not json');
    restoreBlockedNames();
    expect(getDefaultStore().get(blockedNamesAtom)).toEqual(new Set());
  });
});
