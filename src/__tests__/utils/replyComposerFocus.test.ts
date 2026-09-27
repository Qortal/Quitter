import { describe, expect, it } from 'vitest';
import { backButtonHiddenDuringReply } from '../../utils/replyComposerFocus';

describe('backButtonHiddenDuringReply', () => {
  it('hides on a phone as soon as a reply is being written', () => {
    expect(backButtonHiddenDuringReply(true, true, false, false)).toBe(true);
    expect(backButtonHiddenDuringReply(false, true, true, true)).toBe(false);
  });

  it('stays hidden after the field blurs until the keyboard closes', () => {
    expect(backButtonHiddenDuringReply(true, false, true, true)).toBe(true);
    expect(backButtonHiddenDuringReply(true, false, false, true)).toBe(false);
  });

  it('leaves the button up when the keyboard opens outside a reply', () => {
    expect(backButtonHiddenDuringReply(true, false, true, false)).toBe(false);
  });
});
