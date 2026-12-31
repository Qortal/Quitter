import { beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('../../utils/qortalAppMetadata', () => ({
  fetchQortalAppMetadata: vi.fn(async () => ({
    name: 'Q-Share',
    service: 'APP',
    title: 'Q-Share',
    description: '',
    category: '',
    avatarUrl: '/arbitrary/THUMBNAIL/Q-Share/qortal_avatar',
  })),
}));

import {
  loadRevLinkPreview,
  quickRevLinkPreview,
  resetRevLinkPreviews,
} from '../../utils/revLinkPreview';
import { fetchQortalAppMetadata } from '../../utils/qortalAppMetadata';

describe('revLinkPreview', () => {
  beforeEach(() => {
    resetRevLinkPreviews();
    vi.mocked(fetchQortalAppMetadata).mockClear();
  });

  it('names the kind of link straight away', () => {
    expect(
      quickRevLinkPreview('qortal://APP/Q-Tube/video/alice/qtube_vid_x').kind
    ).toBe('Q-Tube');
    expect(
      quickRevLinkPreview('qortal://use-group/action-join/groupid-7').kind
    ).toBe('Q-Chat');
    expect(quickRevLinkPreview('qortal://APP/Torq/post/bob/abc')).toEqual({
      kind: 'Torq',
      title: 'Post by bob',
    });
    expect(quickRevLinkPreview('qortal://APP/Q-Share')).toEqual({
      kind: 'Q-App',
      title: 'Q-Share',
    });
    expect(quickRevLinkPreview('https://www.qortal.org/about')).toEqual({
      kind: 'Web',
      title: 'qortal.org',
    });
  });

  it('fills in a Q-App’s title and avatar, once per link', async () => {
    const first = await loadRevLinkPreview('qortal://APP/Q-Share');
    await loadRevLinkPreview('qortal://APP/Q-Share');
    expect(first).toEqual({
      kind: 'Q-App',
      title: 'Q-Share',
      image: '/arbitrary/THUMBNAIL/Q-Share/qortal_avatar',
    });
    expect(fetchQortalAppMetadata).toHaveBeenCalledTimes(1);
  });
});
