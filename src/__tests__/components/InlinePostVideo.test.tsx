import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen } from '@testing-library/react';
import { createStore, Provider } from 'jotai';

vi.mock('../../components/TorqVideoPlayer', () => ({
  TorqVideoPlayer: (props: { poster?: string; onMinimize?: () => void }) => (
    <div data-testid="player" data-poster={props.poster}>
      <button type="button" onClick={props.onMinimize}>
        Minimize
      </button>
    </div>
  ),
}));

import { InlinePostVideo } from '../../components/InlinePostVideo';
import { backgroundVideosAtom } from '../../state/global/backgroundVideos';
import { resetPostImageObjectUrls } from '../../utils/postImageObjectUrls';

const POSTER = 'data:image/jpeg;base64,/9j/4AAQSkZJRgABAQAAAQABAAD/2wBD';

describe('InlinePostVideo poster', () => {
  const original = {
    create: URL.createObjectURL,
    revoke: URL.revokeObjectURL,
  };

  beforeEach(() => {
    URL.createObjectURL = vi.fn(() => 'blob:poster/1');
    URL.revokeObjectURL = vi.fn();
  });

  afterEach(() => {
    resetPostImageObjectUrls();
    URL.createObjectURL = original.create;
    URL.revokeObjectURL = original.revoke;
  });

  it('shows a base64 thumbnail through a blob: URL, and parks the original', () => {
    const store = createStore();
    const { container } = render(
      <Provider store={store}>
        <InlinePostVideo
          title="Walk"
          poster={POSTER}
          resource={{ name: 'ann', service: 'VIDEO', identifier: 'walk' }}
        />
      </Provider>
    );

    expect(container.querySelector('img')).toHaveAttribute(
      'src',
      'blob:poster/1'
    );

    fireEvent.click(screen.getByRole('button', { name: 'Play Walk' }));
    expect(screen.getByTestId('player')).toHaveAttribute(
      'data-poster',
      'blob:poster/1'
    );

    // The side panel outlives this frame, so it keeps the poster as it came.
    fireEvent.click(screen.getByRole('button', { name: 'Minimize' }));
    expect(store.get(backgroundVideosAtom)[0]?.poster).toBe(POSTER);
  });
});
