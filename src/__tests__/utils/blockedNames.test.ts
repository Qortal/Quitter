import { afterEach, describe, expect, it } from 'vitest';
import { getDefaultStore } from 'jotai';
import {
  blockedNamesAtom,
  hasFetchedBlockedNamesAtom,
} from '../../state/global/blockedNames';
import {
  blockedResourceResponse,
  rememberBlockedNames,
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
});
