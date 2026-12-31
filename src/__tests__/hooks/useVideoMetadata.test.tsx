import { beforeEach, describe, expect, it, vi } from 'vitest';
import { renderHook, waitFor } from '@testing-library/react';

const fetchBase64 = vi.hoisted(() => vi.fn());
const fetchJson = vi.hoisted(() => vi.fn());

vi.mock('qapp-core', () => ({
  base64ToObject: vi.fn(),
  usePublish: () => ({ fetchPublish: fetchBase64 }),
}));
vi.mock('../../utils/fetchPublishJson', () => ({
  fetchPublishJson: fetchJson,
}));

import { useVideoMetadata } from '../../hooks/useVideoMetadata';
import { resetQdnMemoryCache } from '../../utils/qdnMemoryCache';

const videos = [
  { name: 'ann', service: 'DOCUMENT', identifier: 'qtube_vid_walk_metadata' },
];
const metadata = {
  title: 'Walk',
  videoImage: 'data:image/webp;base64,UklGR',
  videoReference: { name: 'ann', service: 'VIDEO', identifier: 'walk' },
};

describe('useVideoMetadata', () => {
  beforeEach(() => {
    resetQdnMemoryCache();
    fetchBase64.mockReset();
    fetchJson.mockReset();
    fetchJson.mockResolvedValue({
      hasResource: true,
      resource: { qortalMetadata: {}, data: metadata },
      error: null,
    });
  });

  it('reads a public video’s metadata as plain JSON, once for every card', async () => {
    const first = renderHook(() => useVideoMetadata(videos));
    const second = renderHook(() => useVideoMetadata(videos));

    await waitFor(() =>
      expect(first.result.current.videosWithMetadata).toHaveLength(1)
    );
    await waitFor(() =>
      expect(second.result.current.videosWithMetadata).toHaveLength(1)
    );
    expect(first.result.current.videosWithMetadata[0].videoUrl).toBe(
      '/arbitrary/VIDEO/ann/walk'
    );
    expect(fetchJson).toHaveBeenCalledTimes(1);
    expect(fetchBase64).not.toHaveBeenCalled();
  });
});
