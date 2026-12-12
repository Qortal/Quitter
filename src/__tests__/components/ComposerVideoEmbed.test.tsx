import { afterEach, describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen } from '@testing-library/react';
import { ThemeProvider, createTheme } from '@mui/material/styles';

vi.mock('qapp-core', () => ({
  showError: vi.fn(),
  showSuccess: vi.fn(),
  useGlobal: () => ({ auth: { name: 'bob' } }),
}));

import {
  ComposerVideoEmbed,
  uploadPreviewMetadata,
} from '../../components/ComposerVideoEmbed';

const qortalRequestMock = vi.fn();
(
  globalThis as unknown as { qortalRequest: typeof qortalRequestMock }
).qortalRequest = qortalRequestMock;

const LONG_DESCRIPTION =
  'Day one at the sea. We walked the whole coast, met a seal, and stayed until the light went. '.repeat(
    6
  );

function renderUpload(
  props: Partial<Parameters<typeof ComposerVideoEmbed>[0]> = {}
) {
  const file = new File(['mp4'], 'sea.mp4', { type: 'video/mp4' });
  const onDisplayChange = vi.fn();
  render(
    <ThemeProvider theme={createTheme()}>
      <ComposerVideoEmbed
        display="card"
        canShowCard
        onDisplayChange={onDisplayChange}
        onRemove={vi.fn()}
        channel="bob"
        metadataIdentifier=""
        metadata={uploadPreviewMetadata(
          {
            title: 'By the sea',
            description: `<p>${LONG_DESCRIPTION}</p>`,
            category: 1,
            duration: 75,
          },
          'bob',
          file
        )}
        localVideoSrc="blob:sea"
        {...props}
      />
    </ThemeProvider>
  );
  return { onDisplayChange };
}

describe('ComposerVideoEmbed', () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('shows a video being uploaded as the card it will post as', () => {
    renderUpload();

    const card = screen.getByTestId('qtube-video-card');
    expect(card).toHaveTextContent('By the sea');
    expect(card).toHaveTextContent('Day one at the sea.');
    expect(card).not.toHaveTextContent('<p>');
    // Played from this device until it is published.
    expect(card.querySelector('video')).toHaveAttribute('src', 'blob:sea');
    // As in the post: its comments and likes go with the post's row, not
    // the card, and nothing goes to the network for them.
    expect(
      screen.queryByRole('button', { name: /Like on Q-Tube/ })
    ).toBeNull();
    expect(screen.queryByTestId('tqc1-comments-button')).toBeNull();
    expect(screen.getByTestId('composer-video-hint')).toHaveTextContent(
      'Its comments, likes and SuperLikes come with your post'
    );
    expect(
      screen.getByRole('button', { name: 'Watch on Q-Tube' })
    ).toBeDisabled();
    expect(qortalRequestMock).not.toHaveBeenCalled();
  });

  it('offers just the video instead', () => {
    const { onDisplayChange } = renderUpload();
    fireEvent.click(screen.getByRole('button', { name: 'Just the video' }));
    expect(onDisplayChange).toHaveBeenCalledWith('video');
  });

  it('shows only the player, with no choice, where a card cannot be', () => {
    renderUpload({ canShowCard: false });

    expect(screen.queryByTestId('qtube-video-card')).toBeNull();
    expect(screen.queryByRole('button', { name: 'With comments & likes' })).toBeNull();
    expect(screen.getByLabelText('By the sea')).toHaveAttribute(
      'src',
      'blob:sea'
    );
  });

  it('opens a long description with Show more, and closes it again', () => {
    // The clamp cuts the description: it is taller than its three lines.
    vi.spyOn(Element.prototype, 'scrollHeight', 'get').mockReturnValue(200);
    vi.spyOn(Element.prototype, 'clientHeight', 'get').mockReturnValue(60);
    renderUpload();

    const more = screen.getByRole('button', { name: 'Show more' });
    expect(more).toHaveAttribute('aria-expanded', 'false');
    fireEvent.click(more);
    expect(screen.getByRole('button', { name: 'Show less' })).toHaveAttribute(
      'aria-expanded',
      'true'
    );
    expect(
      getComputedStyle(screen.getByTestId('embed-description')).overflow
    ).not.toBe('hidden');

    fireEvent.click(screen.getByRole('button', { name: 'Show less' }));
    expect(screen.getByRole('button', { name: 'Show more' })).toBeVisible();
  });

  it('has no Show more for a description that fits', () => {
    renderUpload();
    expect(screen.queryByRole('button', { name: 'Show more' })).toBeNull();
  });
});
