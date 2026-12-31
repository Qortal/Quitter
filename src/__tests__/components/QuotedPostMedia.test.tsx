import { describe, it, expect, vi } from 'vitest';
import { render, screen } from '@testing-library/react';

vi.mock('../../hooks/useVideoMetadata', () => ({
  useVideoMetadata: () => ({ videosWithMetadata: [], isLoading: false }),
}));

vi.mock('../../components/LazyImage', () => ({
  LazyImage: ({ alt }: { alt: string }) => <img alt={alt} />,
}));

vi.mock('../../components/ImageViewer', () => ({
  ImageViewer: () => null,
}));

vi.mock('../../components/InlinePostVideo', () => ({
  InlinePostVideo: () => null,
}));

vi.mock('../../components/AttachmentVideo', () => ({
  AttachmentVideo: () => null,
}));

vi.mock('../../components/PostGifEmbeds', () => ({
  PostGifEmbeds: () => null,
}));

import { QuotedPostMedia } from '../../components/QuotedPostMedia';

const urls = (count: number) =>
  Array.from({ length: count }, (_, index) => `/img/${index}`);

describe('QuotedPostMedia', () => {
  it('shows six of seven pictures three across, and counts the rest', () => {
    render(<QuotedPostMedia imageUrls={urls(7)} gifs={[]} />);

    expect(screen.getAllByTestId('quoted-image')).toHaveLength(6);
    const more = screen.getAllByTestId('quoted-more');
    // Wide: six show and one is left. Narrow (two across): four show.
    expect(more.map((item) => [item.dataset.layout, item.textContent])).toEqual(
      [
        ['narrow', '+3'],
        ['wide', '+1'],
      ]
    );
  });

  it('keeps four pictures two across with nothing to count', () => {
    render(<QuotedPostMedia imageUrls={urls(4)} gifs={[]} />);

    expect(screen.getAllByTestId('quoted-image')).toHaveLength(4);
    expect(screen.queryByTestId('quoted-more')).not.toBeInTheDocument();
  });

  it('shows five pictures three across, with a count only when narrow', () => {
    render(<QuotedPostMedia imageUrls={urls(5)} gifs={[]} />);

    expect(screen.getAllByTestId('quoted-image')).toHaveLength(5);
    const more = screen.getAllByTestId('quoted-more');
    expect(more).toHaveLength(1);
    expect(more[0]).toHaveAttribute('data-layout', 'narrow');
    expect(more[0]).toHaveTextContent('+1');
  });
});
