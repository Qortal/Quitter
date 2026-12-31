import { describe, it, expect, vi, beforeEach } from 'vitest';
import { showSuccess } from 'qapp-core';
import {
  claimCopiedWebLink,
  releaseCopiedWebLink,
  showCopiedWebLink,
} from '../../utils/copiedLinkNotice';

vi.mock('qapp-core', () => ({
  showSuccess: vi.fn(),
}));

describe('copiedLinkNotice', () => {
  beforeEach(() => {
    releaseCopiedWebLink();
    vi.clearAllMocks();
  });

  it('ignores a second claim for the same link during the gap', () => {
    expect(claimCopiedWebLink('https://example.com', 1_000)).toBe(true);
    expect(claimCopiedWebLink('https://example.com', 1_400)).toBe(false);
    expect(claimCopiedWebLink('https://example.com/other', 1_400)).toBe(true);
    expect(claimCopiedWebLink('https://example.com', 1_800)).toBe(true);
  });

  it('asks for the top success notice', () => {
    showCopiedWebLink('Link copied to clipboard!');
    expect(showSuccess).toHaveBeenCalledTimes(1);
    expect(showSuccess).toHaveBeenCalledWith('Link copied to clipboard!');
  });
});
