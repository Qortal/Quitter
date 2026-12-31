import { describe, it, expect } from 'vitest';
import {
  findGroupJoinLinks,
  isGroupJoinLink,
  parseGroupJoinLink,
} from '../../utils/qortalGroupLinks';

describe('parseGroupJoinLink', () => {
  it('parses a Q-Chat group invite link', () => {
    expect(
      parseGroupJoinLink('qortal://use-group/action-join/groupid-1143')
    ).toEqual({ groupId: 1143 });
  });

  it('ignores calendar and malformed links', () => {
    expect(
      parseGroupJoinLink(
        'qortal://use-group/action-calendar/groupid-1143/eventid-06a3daa0-938c-40df-a7fe-a3cec373d992'
      )
    ).toBeNull();
    expect(
      parseGroupJoinLink('qortal://use-group/action-join/groupid-0')
    ).toBeNull();
  });
});

describe('findGroupJoinLinks', () => {
  it('finds unique complete invite links', () => {
    const found = findGroupJoinLinks(
      'Join qortal://use-group/action-join/groupid-1143 and again qortal://use-group/action-join/groupid-1143'
    );
    expect(found).toEqual([
      {
        url: 'qortal://use-group/action-join/groupid-1143',
        groupId: 1143,
      },
    ]);
  });
});

describe('isGroupJoinLink', () => {
  it('accepts invite links with trailing punctuation', () => {
    expect(isGroupJoinLink('qortal://use-group/action-join/groupid-9.')).toBe(
      true
    );
  });
});
