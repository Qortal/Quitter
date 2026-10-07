import { beforeEach, describe, expect, it, vi } from 'vitest';
import { renderHook, waitFor } from '@testing-library/react';

vi.mock('../../utils/revLinkPreview', () => ({
  quickRevLinkPreview: (url: string) => ({ kind: 'Q-App', title: url }),
  loadRevLinkPreview: vi.fn(async () => ({
    kind: 'Q-App',
    title: 'Q-Share',
    subtitle: 'Share files',
  })),
}));

import { useLinkPreview } from '../../hooks/useLinkPreview';
import { loadRevLinkPreview } from '../../utils/revLinkPreview';

describe('useLinkPreview', () => {
  beforeEach(() => {
    vi.mocked(loadRevLinkPreview).mockClear();
  });

  it('shows the link at once, then the loaded card', async () => {
    const { result } = renderHook(() => useLinkPreview('qortal://APP/Q-Share'));
    expect(result.current.title).toBe('qortal://APP/Q-Share');
    await waitFor(() => expect(result.current.title).toBe('Q-Share'));
    expect(loadRevLinkPreview).toHaveBeenCalledWith('qortal://APP/Q-Share');
  });

  it('fetches nothing for small previews', async () => {
    const { result } = renderHook(() =>
      useLinkPreview('qortal://APP/Q-Share', false)
    );
    await Promise.resolve();
    expect(loadRevLinkPreview).not.toHaveBeenCalled();
    expect(result.current.title).toBe('qortal://APP/Q-Share');
  });
});
