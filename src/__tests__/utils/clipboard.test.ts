import { describe, it, expect, vi, beforeEach } from 'vitest';
import { copyToClipboard } from '../../utils/clipboard';

describe('copyToClipboard', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('calls navigator.clipboard.writeText with the provided text', async () => {
    await copyToClipboard('hello world');
    expect(navigator.clipboard.writeText).toHaveBeenCalledWith('hello world');
    expect(navigator.clipboard.writeText).toHaveBeenCalledTimes(1);
  });

  it('resolves without error when clipboard API succeeds', async () => {
    await expect(copyToClipboard('test')).resolves.toBeUndefined();
  });

  it('falls back to execCommand when clipboard API rejects', async () => {
    vi.spyOn(navigator.clipboard, 'writeText').mockRejectedValueOnce(
      new Error('Permission denied')
    );

    const execCommandSpy = vi
      .spyOn(document, 'execCommand')
      .mockReturnValue(true);

    await copyToClipboard('fallback text');

    expect(execCommandSpy).toHaveBeenCalledWith('copy');
  });

  it('removes the temporary textarea from DOM after legacy fallback', async () => {
    vi.spyOn(navigator.clipboard, 'writeText').mockRejectedValueOnce(
      new Error('Permission denied')
    );
    vi.spyOn(document, 'execCommand').mockReturnValue(true);

    const initialChildren = document.body.children.length;
    await copyToClipboard('cleanup test');
    expect(document.body.children.length).toBe(initialChildren);
  });

  it('does not call execCommand when clipboard API succeeds', async () => {
    const execCommandSpy = vi.spyOn(document, 'execCommand');
    await copyToClipboard('no fallback');
    expect(execCommandSpy).not.toHaveBeenCalled();
  });
});
