import { describe, expect, it } from 'vitest';
import {
  PROFILE_TABS,
  centredScrollLeft,
  profileBasePath,
  profileTabFromPath,
  profileTabPath,
  tabsFit,
  visibleProfileTabs,
} from '../../utils/profileTabs';

describe('profileTabFromPath', () => {
  it('reads each tab from its address', () => {
    expect(profileTabFromPath('/user/alice', true)).toBe('posts');
    expect(profileTabFromPath('/user/alice/group-posts', true)).toBe(
      'group-posts'
    );
    expect(profileTabFromPath('/user/alice/revs', true)).toBe('revs');
    expect(profileTabFromPath('/user/alice/replies', true)).toBe('replies');
    expect(profileTabFromPath('/user/alice/likes', true)).toBe('likes');
    expect(profileTabFromPath('/user/alice/followers', true)).toBe('followers');
    expect(profileTabFromPath('/user/alice/following', true)).toBe('following');
  });

  it('keeps people named like a tab on Posts', () => {
    for (const name of [
      'likes',
      'replies',
      'revs',
      'followers',
      'following',
      'group-posts',
    ]) {
      expect(profileTabFromPath(`/user/${name}`, true)).toBe('posts');
    }
    expect(profileTabFromPath('/user/likes/replies', true)).toBe('replies');
  });

  it('opens Posts for Sub Posts when the profile has none', () => {
    expect(profileTabFromPath('/user/alice/group-posts', false)).toBe('posts');
  });

  it('opens Posts for Revs while they are turned off', () => {
    expect(profileTabFromPath('/user/alice/revs', true, false)).toBe('posts');
    expect(profileTabFromPath('/user/alice/likes', true, false)).toBe('likes');
  });

  it('allows a trailing slash', () => {
    expect(profileTabFromPath('/user/alice/likes/', true)).toBe('likes');
    expect(profileTabFromPath('/user/alice/', true)).toBe('posts');
  });
});

describe('profileBasePath', () => {
  it('gives the profile for any of its tabs', () => {
    expect(profileBasePath('/user/alice')).toBe('/user/alice');
    expect(profileBasePath('/user/alice/likes')).toBe('/user/alice');
    expect(profileBasePath('/user/alice/group-posts/')).toBe('/user/alice');
    expect(profileBasePath('/user/Simon%20James/revs')).toBe(
      '/user/Simon%20James'
    );
  });

  it('is null for other pages', () => {
    expect(profileBasePath('/')).toBeNull();
    expect(profileBasePath('/post/alice/p1')).toBeNull();
    expect(profileBasePath('/user/alice/unknown')).toBeNull();
    expect(profileBasePath('/search/creators')).toBeNull();
  });
});

describe('profile tab list', () => {
  it('shows Sub Posts only with a subscription, right after Posts', () => {
    expect(visibleProfileTabs(true).map((tab) => tab.id)).toEqual([
      'posts',
      'group-posts',
      'revs',
      'replies',
      'likes',
      'followers',
      'following',
    ]);
    expect(visibleProfileTabs(false).map((tab) => tab.id)).not.toContain(
      'group-posts'
    );
    // The same list each time, so effects that depend on it stay put.
    expect(visibleProfileTabs(false)).toBe(visibleProfileTabs(false));
  });

  it('leaves out Revs while they are turned off', () => {
    expect(visibleProfileTabs(true, false).map((tab) => tab.id)).toEqual([
      'posts',
      'group-posts',
      'replies',
      'likes',
      'followers',
      'following',
    ]);
    expect(visibleProfileTabs(false, false).map((tab) => tab.id)).toEqual([
      'posts',
      'replies',
      'likes',
      'followers',
      'following',
    ]);
    expect(visibleProfileTabs(true, false)).toBe(
      visibleProfileTabs(true, false)
    );
    expect(visibleProfileTabs(false, false)).toBe(
      visibleProfileTabs(false, false)
    );
  });

  it('builds each tab address from its name', () => {
    expect(profileTabPath('alice', 'posts')).toBe('/user/alice');
    for (const tab of PROFILE_TABS) {
      expect(profileTabFromPath(profileTabPath('alice', tab.id), true)).toBe(
        tab.id
      );
    }
  });
});

describe('tab strip layout', () => {
  it('fits only when every label and its padding fit', () => {
    expect(tabsFit([40, 60, 50], 16, 198)).toBe(true);
    expect(tabsFit([40, 60, 50], 16, 197)).toBe(false);
  });

  it('centres a tab, kept within the scroll range', () => {
    // Strip 300 wide, 600 of tabs.
    expect(centredScrollLeft(300, 100, 300, 600)).toBe(200);
    expect(centredScrollLeft(20, 80, 300, 600)).toBe(0);
    expect(centredScrollLeft(520, 80, 300, 600)).toBe(300);
    // Nothing to scroll.
    expect(centredScrollLeft(200, 80, 300, 300)).toBe(0);
  });
});
