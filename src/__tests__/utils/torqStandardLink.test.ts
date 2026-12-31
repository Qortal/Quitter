import { describe, expect, it, vi } from 'vitest';
import {
  TORQ_STANDARD_LINK,
  isTorqStandardLink,
} from '../../utils/torqStandardLink';

vi.mock('../../utils/hubLocation', () => ({
  currentQortalAppName: () => 'testing',
}));

describe('torqStandardLink', () => {
  it('always names Torq', () => {
    expect(TORQ_STANDARD_LINK).toBe('qortal://APP/Torq/standard');
    expect(isTorqStandardLink(TORQ_STANDARD_LINK)).toBe(true);
  });

  it('reads the link as people write it', () => {
    expect(isTorqStandardLink('qortal://APP/torq/standard/')).toBe(true);
    expect(isTorqStandardLink('qortal://app/Torq/Standard')).toBe(true);
    expect(isTorqStandardLink('qortal://APP/Torq/standard.')).toBe(true);
    expect(isTorqStandardLink(' qortal://APP/Torq/standard?x=1 ')).toBe(true);
  });

  it("takes the running copy's own link", () => {
    expect(isTorqStandardLink('qortal://APP/testing/standard')).toBe(true);
  });

  it('leaves other links alone', () => {
    expect(isTorqStandardLink('qortal://APP/Q-Tube/standard')).toBe(false);
    expect(isTorqStandardLink('qortal://WEBSITE/Torq/standard')).toBe(false);
    expect(isTorqStandardLink('qortal://APP/Torq/standard/more')).toBe(false);
    expect(isTorqStandardLink('qortal://APP/Torq/settings')).toBe(false);
    expect(isTorqStandardLink('qortal://APP/Torq')).toBe(false);
    expect(isTorqStandardLink('')).toBe(false);
  });
});
