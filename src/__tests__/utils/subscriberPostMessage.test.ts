import { describe, expect, it } from 'vitest';
import {
  groupKeyPendingMessage,
  groupMembersOnlyMessage,
  subscriberOnlyMessage,
} from '../../utils/subscriberPostMessage';

describe('subscriberOnlyMessage', () => {
  it('names the account and private group', () => {
    expect(subscriberOnlyMessage('Simon James', 'Mansion')).toBe(
      'This post is for subscribers only. Subscribe to Simon James to be able to read this post and have access to Mansion Private Group.'
    );
  });

  it('does not repeat a group name that already ends with Private Group', () => {
    expect(subscriberOnlyMessage('Simon James', 'Mansion Private Group')).toBe(
      'This post is for subscribers only. Subscribe to Simon James to be able to read this post and have access to Mansion Private Group.'
    );
  });

  it('skips a second Private when the name already says Private, Priv, or similar', () => {
    expect(subscriberOnlyMessage('Simon James', 'Mansion Private')).toBe(
      'This post is for subscribers only. Subscribe to Simon James to be able to read this post and have access to Mansion Private Group.'
    );
    expect(subscriberOnlyMessage('Simon James', 'VIP Priv')).toBe(
      'This post is for subscribers only. Subscribe to Simon James to be able to read this post and have access to VIP Priv Group.'
    );
    expect(subscriberOnlyMessage('Simon James', 'Privilege Lounge')).toBe(
      'This post is for subscribers only. Subscribe to Simon James to be able to read this post and have access to Privilege Lounge Group.'
    );
    expect(subscriberOnlyMessage('Simon James', 'PRVT Club')).toBe(
      'This post is for subscribers only. Subscribe to Simon James to be able to read this post and have access to PRVT Club Group.'
    );
  });

  it('uses a fallback when the group name is still unknown', () => {
    expect(subscriberOnlyMessage('Simon James', null)).toBe(
      'This post is for subscribers only. Subscribe to Simon James to be able to read this post and have access to the Private Group.'
    );
  });
});

describe('private group messages', () => {
  it('tells someone outside the group who can read it', () => {
    expect(groupMembersOnlyMessage('Book club')).toBe(
      'Only members of Book club can read this post, its replies and its poll.'
    );
    expect(groupMembersOnlyMessage('')).toBe(
      'Only members of its private group can read this post, its replies and its poll.'
    );
  });

  it('tells a member the key may still be to come', () => {
    expect(groupKeyPendingMessage('Book club')).toBe(
      "You're in Book club. If you joined after its encryption key was made, a group admin needs to renew the key in Qortal Hub's group chat before you can read it."
    );
  });
});
