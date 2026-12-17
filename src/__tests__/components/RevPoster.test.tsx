import { beforeEach, describe, expect, it, vi } from 'vitest';
import { render, screen } from '@testing-library/react';
import type { RevDocument } from '../../utils/revLayers';

vi.mock('qapp-core', () =>
  import('../../test/qappCoreMock').then((m) => m.qappCoreModuleMock())
);

// What the Rev's document holds, or that it can't be found.
const status: { document: RevDocument | null; missing: boolean } = {
  document: null,
  missing: false,
};
vi.mock('../../hooks/useUserRevArchive', () => ({
  useRevDocumentStatus: () => ({ ...status, retry: () => undefined }),
}));
vi.mock('../../hooks/useIntersectionObserver', () => ({
  useIntersectionObserver: () => true,
}));
vi.mock('../../hooks/useQdnImageSrc', () => ({
  useQdnImageSrc: () => ({
    src: '/poster.webp',
    onError: () => undefined,
    failed: false,
  }),
}));

import { RevPoster } from '../../components/revs/RevPoster';

const covered = {
  layers: [
    {
      id: 'e',
      type: 'emoji',
      emoji: '😌',
      z: 1,
      x: 540,
      y: 700,
      scale: 1,
      rotation: 0,
    },
  ],
} as unknown as RevDocument;

const row = { name: 'ann', identifier: 'r1' };

describe('RevPoster', () => {
  beforeEach(() => {
    status.document = null;
    status.missing = false;
  });

  it('keeps the bare photo blurred until the Rev’s stickers are known', () => {
    const { container } = render(<RevPoster row={row} />);
    const poster = container.querySelector('img')!;
    expect(poster).toHaveAttribute('data-veiled');
    expect(poster.style.filter).toContain('blur');
    expect(screen.queryByTestId('rev-poster-layers')).toBeNull();
  });

  it('shows the Rev as published: its emoji over the photo', () => {
    status.document = covered;
    const { container } = render(<RevPoster row={row} />);
    const poster = container.querySelector('img')!;
    expect(poster).not.toHaveAttribute('data-veiled');
    expect(poster.style.filter).toBe('');
    expect(screen.getByTestId('rev-poster-layers')).toHaveTextContent('😌');
  });

  it('shows nothing of a Rev that can’t be found', () => {
    status.missing = true;
    const { container } = render(<RevPoster row={row} />);
    expect(container.querySelector('img')).toHaveStyle({
      visibility: 'hidden',
    });
  });
});
