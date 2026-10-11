import { describe, expect, it, vi } from 'vitest';
import { render, screen } from '@testing-library/react';
import { ThemeProvider, createTheme } from '@mui/material/styles';

vi.mock('../../components/NewPostInput', () => ({
  NewPostInput: () => (
    <div data-testid="new-post-composer">
      <video data-testid="draft-video" />
      <audio data-testid="draft-song" />
    </div>
  ),
}));

vi.mock('../../components/QortalAvatar', () => ({
  QortalAvatar: () => null,
}));

vi.mock('../../components/ReplyTargetPreview', () => ({
  ReplyTargetPreview: () => null,
}));

import { NewPostModal } from '../../components/NewPostModal';

function composer(hidden: boolean) {
  return (
    <ThemeProvider theme={createTheme()}>
      <NewPostModal open hidden={hidden} onClose={() => {}} onPost={() => {}} />
    </ThemeProvider>
  );
}

describe('NewPostModal media', () => {
  it('stops a video or song in the draft while it is hidden for publishing', () => {
    const { rerender } = render(composer(false));
    const video = screen.getByTestId('draft-video') as HTMLVideoElement;
    const song = screen.getByTestId('draft-song') as HTMLAudioElement;
    const pauseVideo = vi.fn();
    const pauseSong = vi.fn();
    video.pause = pauseVideo;
    song.pause = pauseSong;

    rerender(composer(true));
    expect(pauseVideo).toHaveBeenCalledTimes(1);
    expect(pauseSong).toHaveBeenCalledTimes(1);

    // Back for editing after a declined publish: nothing more is stopped.
    rerender(composer(false));
    expect(pauseVideo).toHaveBeenCalledTimes(1);
  });
});
