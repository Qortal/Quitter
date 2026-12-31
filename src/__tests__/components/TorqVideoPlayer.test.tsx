import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { act, createRef } from 'react';

const saveQdnFile = vi.fn(async () => undefined);
const downloadResource = vi.fn();
const resourceStatus = {
  status: 'INITIAL',
  percentLoaded: 0,
  numberOfPeers: undefined as number | undefined,
  estimatedTimeRemaining: undefined as number | undefined,
};

vi.mock('qapp-core', () => ({
  VideoPlayer: ({ onPlay }: { onPlay?: () => void }) => (
    <>
      <video data-testid="mock-video" src="/arbitrary/VIDEO/alice/sunset" />
      <button type="button" onClick={() => onPlay?.()}>
        ready
      </button>
    </>
  ),
  showSuccess: vi.fn(),
  showError: vi.fn(),
  useResourceStatus: () => ({ ...resourceStatus, downloadResource }),
}));

vi.mock('../../utils/saveQdnFile', () => ({
  saveQdnFile: (...args: unknown[]) => saveQdnFile(...args),
}));

import { TorqVideoPlayer } from '../../components/TorqVideoPlayer';
import { fullScreenRequests, phoneInGo } from '../../test/goFullScreen';
import { goEndsFullScreen } from '../../test/goBack';

describe('TorqVideoPlayer', () => {
  it('pauses when the file becomes ready, and plays after a pointer press', () => {
    const video = document.createElement('video');
    const pause = vi.spyOn(video, 'pause');
    const videoRef = createRef<HTMLVideoElement>();
    videoRef.current = video;

    render(
      <TorqVideoPlayer
        videoRef={videoRef}
        resource={{ name: 'alice', service: 'VIDEO', identifier: 'sunset' }}
      />
    );

    fireEvent.click(screen.getByRole('button', { name: 'ready' }));
    expect(pause).toHaveBeenCalled();

    pause.mockClear();
    const now = vi.spyOn(performance, 'now').mockReturnValue(1_000);
    fireEvent.pointerDown(document.querySelector('[data-player-key]')!);
    now.mockReturnValue(1_200);
    fireEvent.click(screen.getByRole('button', { name: 'ready' }));
    expect(pause).not.toHaveBeenCalled();

    pause.mockClear();
    now.mockReturnValue(5_000);
    fireEvent.click(screen.getByRole('button', { name: 'ready' }));
    expect(pause).toHaveBeenCalled();
  });

  it('plays in the post once the file is ready', () => {
    const video = document.createElement('video');
    const pause = vi.spyOn(video, 'pause');
    const videoRef = createRef<HTMLVideoElement>();
    videoRef.current = video;

    render(
      <TorqVideoPlayer
        playWhenReady
        videoRef={videoRef}
        resource={{ name: 'alice', service: 'VIDEO', identifier: 'sunset' }}
      />
    );

    fireEvent.click(screen.getByRole('button', { name: 'ready' }));
    expect(pause).not.toHaveBeenCalled();
  });

  it('saves the video file and keeps Save inside the fullscreen frame', async () => {
    const videoRef = createRef<HTMLVideoElement>();
    videoRef.current = document.createElement('video');
    render(
      <TorqVideoPlayer
        videoRef={videoRef}
        filename="sunset.mp4"
        resource={{ name: 'alice', service: 'VIDEO', identifier: 'sunset' }}
        encryption={{
          encryptionType: 'streamed-v1',
          key: 'key',
          iv: 'iv',
          mimeType: 'video/mp4',
        }}
      />
    );

    fireEvent.click(screen.getByRole('button', { name: 'Save video' }));
    await waitFor(() => {
      expect(saveQdnFile).toHaveBeenCalledWith({
        name: 'alice',
        service: 'VIDEO',
        identifier: 'sunset',
        filename: 'sunset.mp4',
        mimeType: 'video/mp4',
        key: 'key',
        iv: 'iv',
      });
    });

    const player = document.querySelector('[data-player-key]') as HTMLElement;
    const frame = document.createElement('div');
    player.appendChild(frame);
    const original = Object.getOwnPropertyDescriptor(
      document,
      'fullscreenElement'
    );
    Object.defineProperty(document, 'fullscreenElement', {
      configurable: true,
      get: () => frame,
    });
    await act(async () => {
      document.dispatchEvent(new Event('fullscreenchange'));
    });

    const save = screen.getByRole('button', { name: 'Save video' });
    const actions = screen.getByTestId('video-corner-actions');
    expect(save).not.toHaveTextContent(/save/i);
    expect(actions).toHaveStyle({
      top: '10px',
      right: '10px',
      display: 'flex',
    });
    expect(frame.contains(save)).toBe(true);
    expect(frame.contains(actions)).toBe(true);

    if (original)
      Object.defineProperty(document, 'fullscreenElement', original);
    else delete (document as { fullscreenElement?: Element }).fullscreenElement;
  });

  it('keeps minimize on a Subscreen or Q-Tube card while the video is still fetching', () => {
    const videoRef = createRef<HTMLVideoElement>();
    const onMinimize = vi.fn();
    render(
      <TorqVideoPlayer
        embed
        playWhenReady
        onMinimize={onMinimize}
        videoRef={videoRef}
        resource={{ name: 'alice', service: 'VIDEO', identifier: 'sunset' }}
      />
    );

    fireEvent.click(screen.getByRole('button', { name: 'Minimize video' }));
    expect(onMinimize).toHaveBeenCalledTimes(1);
  });

  it('shows save and minimize over a playing video, then hides them when the pointer leaves', () => {
    const videoRef = createRef<HTMLVideoElement>();
    const onMinimize = vi.fn();
    render(
      <TorqVideoPlayer
        playWhenReady
        onMinimize={onMinimize}
        videoRef={videoRef}
        resource={{ name: 'alice', service: 'VIDEO', identifier: 'sunset' }}
      />
    );

    const actions = screen.getByTestId('video-corner-actions');
    expect(actions).toHaveStyle({
      top: '10px',
      right: '10px',
      display: 'flex',
    });
    expect(
      screen.getByRole('button', { name: 'Save video' })
    ).not.toHaveTextContent(/save/i);
    const buttons = actions.querySelectorAll('button');
    expect(buttons[0]).toHaveAccessibleName('Save video');
    expect(buttons[buttons.length - 1]).toHaveAccessibleName('Minimize video');

    const player = screen.getByTestId('mock-video').parentElement!;
    fireEvent.play(screen.getByTestId('mock-video'));
    expect(screen.queryByTestId('video-corner-actions')).toBeNull();

    fireEvent.pointerEnter(player);
    const save = screen.getByRole('button', { name: 'Save video' });
    expect(save).toHaveStyle({ background: 'rgba(0, 0, 0, 0.3)' });
    fireEvent.mouseEnter(save);
    expect(save).toHaveStyle({ background: 'rgba(255, 255, 255, 0.24)' });

    fireEvent.pointerLeave(player);
    expect(screen.queryByTestId('video-corner-actions')).toBeNull();

    fireEvent.pointerEnter(player);
    fireEvent.click(screen.getByRole('button', { name: 'Minimize video' }));
    expect(onMinimize).toHaveBeenCalledOnce();
  });

  it('pauses and resumes when the picture is tapped on a phone', async () => {
    const original = window.matchMedia;
    window.matchMedia = ((query: string) => ({
      matches:
        query.includes('hover: none') || query.includes('pointer: coarse'),
      media: query,
      onchange: null,
      addListener() {},
      removeListener() {},
      addEventListener() {},
      removeEventListener() {},
      dispatchEvent() {
        return false;
      },
    })) as typeof window.matchMedia;

    try {
      const videoRef = createRef<HTMLVideoElement>();
      render(
        <TorqVideoPlayer
          playWhenReady
          onMinimize={vi.fn()}
          videoRef={videoRef}
          resource={{ name: 'alice', service: 'VIDEO', identifier: 'sunset' }}
        />
      );
      const video = screen.getByTestId('mock-video') as HTMLVideoElement;
      const pause = vi
        .spyOn(video, 'pause')
        .mockImplementation(() => undefined);
      const play = vi
        .spyOn(video, 'play')
        .mockImplementation(() => Promise.resolve());
      Object.defineProperty(video, 'paused', {
        configurable: true,
        get: () => false,
      });

      fireEvent.play(video);
      expect(screen.queryByTestId('video-corner-actions')).toBeNull();

      const overlay = document.createElement('div');
      overlay.style.cssText =
        'position:absolute;z-index:1;top:0px;left:0px;right:0px;bottom:0px;display:block';
      act(() => {
        video.parentElement!.append(overlay);
      });
      expect(
        await screen.findByRole('button', { name: 'Save video' })
      ).toBeTruthy();
      expect(
        screen.getByRole('button', { name: 'Minimize video' })
      ).toBeTruthy();
      act(() => {
        overlay.remove();
      });
      await waitFor(() => {
        expect(screen.queryByTestId('video-corner-actions')).toBeNull();
      });

      fireEvent.click(video);
      expect(pause).toHaveBeenCalledOnce();

      Object.defineProperty(video, 'paused', {
        configurable: true,
        get: () => true,
      });
      fireEvent.pause(video);
      expect(screen.getByTestId('video-corner-actions')).toBeTruthy();
      fireEvent.click(video);
      expect(play).toHaveBeenCalledOnce();

      fireEvent.play(video);
      fireEvent.pointerLeave(video.parentElement!);
      expect(screen.queryByTestId('video-corner-actions')).toBeNull();

      const frame = document.createElement('div');
      video.parentElement!.append(frame);
      const previousFullscreen = Object.getOwnPropertyDescriptor(
        document,
        'fullscreenElement'
      );
      Object.defineProperty(document, 'fullscreenElement', {
        configurable: true,
        get: () => frame,
      });
      act(() => {
        document.dispatchEvent(new Event('fullscreenchange'));
      });
      expect(screen.queryByTestId('video-corner-actions')).toBeNull();
      expect(video.style.getPropertyValue('height')).toBe('100%');
      if (previousFullscreen) {
        Object.defineProperty(
          document,
          'fullscreenElement',
          previousFullscreen
        );
      } else {
        delete (document as { fullscreenElement?: Element }).fullscreenElement;
      }
    } finally {
      window.matchMedia = original;
    }
  });

  it('shows the player controls when the pointer moves over a playing video', () => {
    const videoRef = createRef<HTMLVideoElement>();
    const seen = vi.fn();
    render(
      <TorqVideoPlayer
        playWhenReady
        videoRef={videoRef}
        resource={{ name: 'alice', service: 'VIDEO', identifier: 'sunset' }}
      />
    );

    const video = screen.getByTestId('mock-video');
    video.parentElement?.addEventListener('touchstart', seen);
    fireEvent.play(video);
    fireEvent.pointerMove(video.parentElement!);

    expect(seen).toHaveBeenCalled();
  });

  it('fills the phone upright from the fullscreen button and rotates only from the horizontal icon', () => {
    const original = window.matchMedia;
    window.matchMedia = ((query: string) => ({
      matches: query.includes('max-width: 1000px'),
      media: query,
      onchange: null,
      addListener() {},
      removeListener() {},
      addEventListener() {},
      removeEventListener() {},
      dispatchEvent() {
        return false;
      },
    })) as typeof window.matchMedia;
    const requestFullscreen = vi.fn();
    try {
      const video = document.createElement('video');
      Object.defineProperty(video, 'videoWidth', {
        configurable: true,
        get: () => 1920,
      });
      Object.defineProperty(video, 'videoHeight', {
        configurable: true,
        get: () => 1080,
      });
      const videoRef = createRef<HTMLVideoElement>();
      videoRef.current = video;
      render(
        <TorqVideoPlayer
          playWhenReady
          videoRef={videoRef}
          resource={{ name: 'alice', service: 'VIDEO', identifier: 'sunset' }}
        />
      );
      fireEvent(video, new Event('loadedmetadata'));
      const player = document.querySelector('[data-player-key]') as HTMLElement;
      const cluster = document.createElement('div');
      cluster.dataset.torqControlCluster = 'fullscreen';
      const button = document.createElement('button');
      button.type = 'button';
      button.textContent = 'Fullscreen';
      button.addEventListener('click', () => {
        const host = globalThis as { __torqVideoOrientation?: string };
        if (host.__torqVideoOrientation === 'landscape') requestFullscreen();
      });
      cluster.append(button);
      player.append(cluster);

      fireEvent.click(button);
      expect(requestFullscreen).not.toHaveBeenCalled();
      expect(player).toHaveAttribute('data-portrait-stage', 'true');
      expect(player).toHaveStyle({ position: 'fixed' });

      fireEvent.click(
        screen.getByRole('button', { name: 'View video horizontally' })
      );
      expect(requestFullscreen).toHaveBeenCalledOnce();
    } finally {
      window.matchMedia = original;
    }
  });

  it('fills the phone’s screen in Qortal GO while the video stands upright', async () => {
    const restore = phoneInGo(['max-width: 1000px']);
    const qortalRequest = vi.fn(async () => true);
    vi.stubGlobal('qortalRequest', qortalRequest);
    try {
      const video = document.createElement('video');
      const videoRef = createRef<HTMLVideoElement>();
      videoRef.current = video;
      render(
        <TorqVideoPlayer
          playWhenReady
          videoRef={videoRef}
          resource={{ name: 'alice', service: 'VIDEO', identifier: 'sunset' }}
        />
      );
      const player = document.querySelector('[data-player-key]') as HTMLElement;
      const cluster = document.createElement('div');
      cluster.dataset.torqControlCluster = 'fullscreen';
      const button = document.createElement('button');
      button.type = 'button';
      cluster.append(button);
      player.append(cluster);
      expect(fullScreenRequests(qortalRequest)).toEqual([]);

      fireEvent.click(button);
      expect(player).toHaveAttribute('data-portrait-stage', 'true');
      expect(fullScreenRequests(qortalRequest)).toEqual([true]);

      fireEvent.click(button);
      expect(player).toHaveAttribute('data-portrait-stage', 'false');
      await waitFor(() =>
        expect(fullScreenRequests(qortalRequest)).toEqual([true, false])
      );
    } finally {
      vi.unstubAllGlobals();
      restore();
    }
  });

  it('clears a phone’s controls the moment a video on the upright stage plays', () => {
    const restore = phoneInGo(['max-width: 1000px']);
    vi.stubGlobal(
      'qortalRequest',
      vi.fn(async () => true)
    );
    try {
      const videoRef = createRef<HTMLVideoElement>();
      render(
        <TorqVideoPlayer
          playWhenReady
          videoRef={videoRef}
          resource={{ name: 'alice', service: 'VIDEO', identifier: 'sunset' }}
        />
      );
      const player = document.querySelector('[data-player-key]') as HTMLElement;
      const video = screen.getByTestId('mock-video');
      const cluster = document.createElement('div');
      cluster.dataset.torqControlCluster = 'fullscreen';
      const button = document.createElement('button');
      button.type = 'button';
      cluster.append(button);
      // The player's own layer of buttons, as it sits over the picture.
      const overlay = document.createElement('div');
      Object.assign(overlay.style, {
        position: 'absolute',
        zIndex: '1',
        top: '0px',
        left: '0px',
        right: '0px',
        bottom: '0px',
      });
      const dismissed = vi.fn();
      overlay.addEventListener('click', dismissed);
      player.append(cluster, overlay);

      // In the post the controls keep their own few seconds.
      fireEvent.play(video);
      expect(dismissed).not.toHaveBeenCalled();
      fireEvent.pause(video);

      fireEvent.click(button);
      expect(player).toHaveAttribute('data-portrait-stage', 'true');
      expect(dismissed).not.toHaveBeenCalled();

      fireEvent.play(video);
      expect(dismissed).toHaveBeenCalledOnce();
    } finally {
      vi.unstubAllGlobals();
      restore();
    }
  });

  it('steps out of the upright video stage on Android Back in Qortal GO', () => {
    const restore = phoneInGo(['max-width: 1000px']);
    const qortalRequest = vi.fn(async () => true);
    vi.stubGlobal('qortalRequest', qortalRequest);
    try {
      const videoRef = createRef<HTMLVideoElement>();
      render(
        <TorqVideoPlayer
          videoRef={videoRef}
          resource={{ name: 'alice', service: 'VIDEO', identifier: 'sunset' }}
        />
      );
      const player = document.querySelector('[data-player-key]') as HTMLElement;
      const cluster = document.createElement('div');
      cluster.dataset.torqControlCluster = 'fullscreen';
      const button = document.createElement('button');
      button.type = 'button';
      cluster.append(button);
      player.append(cluster);

      fireEvent.click(button);
      expect(player).toHaveAttribute('data-portrait-stage', 'true');
      goEndsFullScreen();
      expect(player).toHaveAttribute('data-portrait-stage', 'false');
      expect(fullScreenRequests(qortalRequest)).toEqual([true]);
    } finally {
      vi.unstubAllGlobals();
      restore();
    }
  });

  it('lets a desktop fullscreen click through and covers the page if the browser blocks it', () => {
    const host = globalThis as { __torqPortraitFullscreen?: boolean };
    const videoRef = createRef<HTMLVideoElement>();
    render(
      <TorqVideoPlayer
        playWhenReady
        videoRef={videoRef}
        resource={{ name: 'alice', service: 'VIDEO', identifier: 'sunset' }}
      />
    );

    const player = document.querySelector('[data-player-key]') as HTMLElement;
    const cluster = document.createElement('div');
    cluster.dataset.torqControlCluster = 'fullscreen';
    const button = document.createElement('button');
    const requestFullscreen = vi.fn();
    button.addEventListener('click', requestFullscreen);
    cluster.append(button);
    player.append(cluster);

    fireEvent.click(button);
    expect(requestFullscreen).toHaveBeenCalledOnce();
    expect(player).toHaveAttribute('data-portrait-stage', 'false');
    expect(host.__torqPortraitFullscreen).not.toBe(true);

    act(() => {
      button.dispatchEvent(new Event('fullscreenerror', { bubbles: true }));
    });
    expect(player).toHaveAttribute('data-portrait-stage', 'true');
    expect(player).toHaveStyle({ position: 'fixed' });
  });

  it('clears the controls from a fullscreen video as it plays, and brings them back for a moving pointer', async () => {
    vi.useFakeTimers();
    const videoRef = createRef<HTMLVideoElement>();
    render(
      <TorqVideoPlayer
        playWhenReady
        videoRef={videoRef}
        resource={{ name: 'alice', service: 'VIDEO', identifier: 'sunset' }}
      />
    );

    const player = document.querySelector('[data-player-key]') as HTMLElement;
    const frame = document.createElement('div');
    player.appendChild(frame);
    const original = Object.getOwnPropertyDescriptor(
      document,
      'fullscreenElement'
    );
    Object.defineProperty(document, 'fullscreenElement', {
      configurable: true,
      get: () => frame,
    });
    try {
      await act(async () => {
        document.dispatchEvent(new Event('fullscreenchange'));
      });
      const video = screen.getByTestId('mock-video');
      const shown = vi.fn();
      video.parentElement?.addEventListener('touchstart', shown);

      // The pointer is already over the picture when playback starts.
      fireEvent.pointerMove(player, { clientX: 300, clientY: 200 });
      fireEvent.play(video);
      expect(screen.queryByTestId('video-corner-actions')).toBeNull();
      expect(player).toHaveAttribute('data-controls-idle', 'true');
      expect(shown).not.toHaveBeenCalled();

      // A repeat of the same position is the browser, not the person.
      fireEvent.pointerMove(player, { clientX: 300, clientY: 200 });
      expect(screen.queryByTestId('video-corner-actions')).toBeNull();

      fireEvent.pointerMove(player, { clientX: 320, clientY: 210 });
      expect(screen.getByTestId('video-corner-actions')).toBeInTheDocument();
      expect(player).toHaveAttribute('data-controls-idle', 'false');
      expect(shown).toHaveBeenCalled();

      act(() => {
        vi.advanceTimersByTime(1900);
      });
      expect(screen.getByTestId('video-corner-actions')).toBeInTheDocument();
      act(() => {
        vi.advanceTimersByTime(200);
      });
      expect(screen.queryByTestId('video-corner-actions')).toBeNull();
      expect(player).toHaveAttribute('data-controls-idle', 'true');
    } finally {
      vi.useRealTimers();
      if (original)
        Object.defineProperty(document, 'fullscreenElement', original);
      else
        delete (document as { fullscreenElement?: Element }).fullscreenElement;
    }
  });

  it('opens fullscreen on a double click and leaves it on the next', async () => {
    const videoRef = createRef<HTMLVideoElement>();
    render(
      <TorqVideoPlayer
        playWhenReady
        videoRef={videoRef}
        resource={{ name: 'alice', service: 'VIDEO', identifier: 'sunset' }}
      />
    );

    const player = document.querySelector('[data-player-key]') as HTMLElement;
    const video = screen.getByTestId('mock-video');
    const cluster = document.createElement('div');
    cluster.dataset.torqControlCluster = 'fullscreen';
    const button = document.createElement('button');
    const requestFullscreen = vi.fn();
    button.addEventListener('click', requestFullscreen);
    cluster.append(button);
    player.append(cluster);

    fireEvent.doubleClick(video);
    expect(requestFullscreen).toHaveBeenCalledOnce();

    // A double click on a control belongs to that control.
    fireEvent.doubleClick(button);
    expect(requestFullscreen).toHaveBeenCalledOnce();

    // The second click of a pair can land on a pause button the first one
    // brought up. The video carries on as it was.
    const play = vi
      .spyOn(video as HTMLVideoElement, 'play')
      .mockResolvedValue();
    Object.defineProperty(video, 'paused', {
      configurable: true,
      value: false,
    });
    fireEvent.mouseDown(video, { detail: 1 });
    Object.defineProperty(video, 'paused', { configurable: true, value: true });
    fireEvent.mouseDown(video, { detail: 2 });
    fireEvent.doubleClick(video);
    expect(play).toHaveBeenCalledOnce();
    expect(requestFullscreen).toHaveBeenCalledTimes(2);
    requestFullscreen.mockClear();

    const frame = document.createElement('div');
    player.appendChild(frame);
    const original = Object.getOwnPropertyDescriptor(
      document,
      'fullscreenElement'
    );
    const exitFullscreen = vi.fn(async () => undefined);
    const originalExit = document.exitFullscreen;
    document.exitFullscreen = exitFullscreen;
    Object.defineProperty(document, 'fullscreenElement', {
      configurable: true,
      get: () => frame,
    });
    try {
      await act(async () => {
        document.dispatchEvent(new Event('fullscreenchange'));
      });
      fireEvent.doubleClick(video);
      expect(exitFullscreen).toHaveBeenCalledOnce();
      expect(requestFullscreen).not.toHaveBeenCalled();
    } finally {
      document.exitFullscreen = originalExit;
      if (original)
        Object.defineProperty(document, 'fullscreenElement', original);
      else
        delete (document as { fullscreenElement?: Element }).fullscreenElement;
    }
  });

  it('steps out of the page-covering stage on a double click', () => {
    const videoRef = createRef<HTMLVideoElement>();
    render(
      <TorqVideoPlayer
        playWhenReady
        videoRef={videoRef}
        resource={{ name: 'alice', service: 'VIDEO', identifier: 'sunset' }}
      />
    );

    const player = document.querySelector('[data-player-key]') as HTMLElement;
    const cluster = document.createElement('div');
    cluster.dataset.torqControlCluster = 'fullscreen';
    const button = document.createElement('button');
    cluster.append(button);
    player.append(cluster);

    fireEvent.doubleClick(screen.getByTestId('mock-video'));
    act(() => {
      button.dispatchEvent(new Event('fullscreenerror', { bubbles: true }));
    });
    expect(player).toHaveAttribute('data-portrait-stage', 'true');

    fireEvent.doubleClick(screen.getByTestId('mock-video'));
    expect(player).toHaveAttribute('data-portrait-stage', 'false');
  });

  it('loads the file again when the first attempt is rejected', async () => {
    const videoRef = createRef<HTMLVideoElement>();
    render(
      <TorqVideoPlayer
        playWhenReady
        videoRef={videoRef}
        resource={{ name: 'alice', service: 'VIDEO', identifier: 'sunset' }}
      />
    );

    const video = screen.getByTestId('mock-video') as HTMLVideoElement;
    Object.defineProperty(video, 'error', {
      configurable: true,
      get: () => ({ code: 4 }),
    });
    fireEvent.error(video);

    expect(await screen.findByRole('status')).toHaveTextContent(
      'Loading video…'
    );
    await waitFor(() => {
      expect(document.querySelector('[data-player-key="1"]')).toBeTruthy();
    });
    expect(
      document.querySelector('[data-play-when-ready="true"]')
    ).toBeTruthy();
  });

  it("keeps the fetching overlay inside the player, under a post's like list", () => {
    const videoRef = createRef<HTMLVideoElement>();
    render(
      <TorqVideoPlayer
        embed
        videoRef={videoRef}
        resource={{ name: 'alice', service: 'VIDEO', identifier: 'sunset' }}
      />
    );
    const player = document.querySelector('[data-player-key]') as HTMLElement;
    expect(player.style.isolation).toBe('isolate');
  });

  it("shows Torq's fetch card with progress and peers while the file downloads", () => {
    Object.assign(resourceStatus, {
      status: 'DOWNLOADING',
      percentLoaded: 50,
      numberOfPeers: 6,
      estimatedTimeRemaining: 75,
    });
    try {
      const videoRef = createRef<HTMLVideoElement>();
      const onMinimize = vi.fn();
      render(
        <TorqVideoPlayer
          embed
          onMinimize={onMinimize}
          videoRef={videoRef}
          resource={{ name: 'alice', service: 'VIDEO', identifier: 'sunset' }}
        />
      );
      const card = screen.getByTestId('torq-video-loading');
      expect(card).toHaveTextContent('Fetching from Qortal');
      expect(card).toHaveTextContent('50%');
      expect(card).toHaveTextContent('1m 15s left');
      expect(card).toHaveTextContent('6 peers');
      // Save and minimize stay reachable over the card.
      fireEvent.click(screen.getByRole('button', { name: 'Minimize video' }));
      expect(onMinimize).toHaveBeenCalledTimes(1);
    } finally {
      Object.assign(resourceStatus, {
        status: 'INITIAL',
        percentLoaded: 0,
        numberOfPeers: undefined,
        estimatedTimeRemaining: undefined,
      });
    }
  });

  it('offers a retry when peers cannot be reached, and hides the card once ready', () => {
    resourceStatus.status = 'FAILED_TO_DOWNLOAD';
    try {
      const videoRef = createRef<HTMLVideoElement>();
      const { rerender } = render(
        <TorqVideoPlayer
          videoRef={videoRef}
          resource={{ name: 'alice', service: 'VIDEO', identifier: 'sunset' }}
        />
      );
      fireEvent.click(screen.getByRole('button', { name: 'Try again' }));
      expect(downloadResource).toHaveBeenCalledTimes(1);

      resourceStatus.status = 'READY';
      rerender(
        <TorqVideoPlayer
          videoRef={videoRef}
          resource={{ name: 'alice', service: 'VIDEO', identifier: 'sunset' }}
        />
      );
      expect(screen.queryByTestId('torq-video-loading')).toBeNull();
    } finally {
      resourceStatus.status = 'INITIAL';
    }
  });
});
