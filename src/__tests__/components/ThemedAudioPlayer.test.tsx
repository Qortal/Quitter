import { describe, expect, it, vi, beforeEach, afterEach } from 'vitest';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { ThemeProvider, createTheme } from '@mui/material/styles';

const waitForQdnResource = vi.hoisted(() =>
  vi.fn(async () => true)
);
const fetchQdnBlob = vi.hoisted(() => vi.fn());

vi.mock('../../components/ImageViewer', () => ({
  ImageViewer: ({
    open,
    images,
    onClose,
  }: {
    open: boolean;
    images: string[];
    onClose: () => void;
  }) =>
    open ? (
      <div>
        <button type="button" aria-label="Close image" onClick={onClose} />
        {images[0] ? <img alt="" src={images[0]} /> : null}
      </div>
    ) : null,
}));

vi.mock('../../utils/qdnAttachments', async (importOriginal) => {
  const actual = await importOriginal<
    typeof import('../../utils/qdnAttachments')
  >();
  return {
    ...actual,
    waitForQdnResource,
    fetchQdnBlob,
  };
});

import { ThemedAudioPlayer } from '../../components/ThemedAudioPlayer';

const track = {
  name: 'alice',
  service: 'AUDIO',
  identifier: 'song-1',
  filename: 'night.mp3',
  mimeType: 'audio/mpeg',
  title: 'Night Drive',
};

function renderPlayer() {
  return render(
    <ThemeProvider theme={createTheme()}>
      <ThemedAudioPlayer attachment={track} />
    </ThemeProvider>
  );
}

describe('ThemedAudioPlayer', () => {
  beforeEach(() => {
    waitForQdnResource.mockReset();
    fetchQdnBlob.mockReset();
    Object.defineProperty(HTMLMediaElement.prototype, 'play', {
      configurable: true,
      value: vi.fn().mockResolvedValue(undefined),
    });
    Object.defineProperty(HTMLMediaElement.prototype, 'pause', {
      configurable: true,
      value: vi.fn(),
    });
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('shows fetch progress when play is clicked before QDN is ready', async () => {
    const resolvers: Array<(ready: boolean) => void> = [];
    waitForQdnResource.mockImplementation(async (_n, _s, _i, options) => {
      options?.onProgress?.({
        ready: false,
        percent: 42,
        status: 'DOWNLOADING',
      });
      return new Promise<boolean>((resolve) => {
        resolvers.push(resolve);
      });
    });

    renderPlayer();
    fireEvent.click(screen.getByLabelText('Play'));

    expect(await screen.findByLabelText('Fetching audio')).toBeInTheDocument();
    expect(
      screen.getByLabelText('Fetching audio from QDN')
    ).toBeInTheDocument();
    expect(screen.getByText('42%')).toBeInTheDocument();
    expect(screen.getByText(/Fetching from QDN… 42%/)).toBeInTheDocument();
    expect(screen.queryByLabelText('Seek')).toBeNull();

    resolvers.forEach((resolve) => resolve(true));
    await waitFor(() => {
      expect(screen.getByLabelText('Pause')).toBeInTheDocument();
    });
    expect(screen.getByLabelText('Seek')).toBeInTheDocument();
    expect(HTMLMediaElement.prototype.play).toHaveBeenCalled();
  });

  it('shows a full seek timeline under the playback options', () => {
    waitForQdnResource.mockResolvedValue(true);
    renderPlayer();
    expect(screen.getByLabelText('Seek')).toBeInTheDocument();
    expect(screen.getByLabelText('Play')).toBeInTheDocument();
    expect(screen.getByLabelText('Volume')).toBeInTheDocument();
    expect(screen.getByLabelText('Playback speed')).toBeInTheDocument();
  });

  it('lets the user pick playback speed from a dropdown', () => {
    waitForQdnResource.mockResolvedValue(true);
    renderPlayer();
    const speed = screen.getByRole('combobox', { name: 'Playback speed' });
    expect(speed).toHaveTextContent('1×');
    fireEvent.mouseDown(speed);
    const option = (name: string) => screen.getByRole('option', { name });
    expect(option('0.5×')).toBeInTheDocument();
    expect(option('0.75×')).toBeInTheDocument();
    expect(option('1×')).toBeInTheDocument();
    expect(option('1.25×')).toBeInTheDocument();
    expect(option('1.5×')).toBeInTheDocument();
    expect(option('2×')).toBeInTheDocument();
    fireEvent.click(option('0.5×'));
    expect(speed).toHaveTextContent('0.5×');
    fireEvent.mouseDown(speed);
    fireEvent.click(option('1.25×'));
    expect(speed).toHaveTextContent('1.25×');
    expect(speed).not.toHaveTextContent('…');
    fireEvent.mouseDown(speed);
    fireEvent.click(option('2×'));
    expect(speed).toHaveTextContent('2×');
  });

  it('renders the track title in a sliding container', () => {
    waitForQdnResource.mockResolvedValue(true);
    renderPlayer();
    const title = screen.getByTestId('audio-title');
    expect(title).toHaveTextContent('Night Drive');
    expect(title).not.toHaveAttribute('data-title-carousel');
  });

  it('opens the cover image full screen', async () => {
    waitForQdnResource.mockResolvedValue(true);
    render(
      <ThemeProvider theme={createTheme()}>
        <ThemedAudioPlayer
          attachment={{
            ...track,
            thumbnail: {
              name: 'alice',
              service: 'IMAGE',
              identifier: 'cover-1',
            },
          }}
        />
      </ThemeProvider>
    );
    fireEvent.click(screen.getByLabelText('View cover'));
    expect(await screen.findByLabelText('Close image')).toBeInTheDocument();
  });

  it('keeps Save on the main player with the title and publisher', () => {
    waitForQdnResource.mockResolvedValue(true);
    render(
      <ThemeProvider theme={createTheme()}>
        <ThemedAudioPlayer attachment={track} onSave={vi.fn()} />
      </ThemeProvider>
    );
    const save = screen.getByTestId('audio-save');
    expect(save).toHaveTextContent('Save');
    expect(screen.getByTestId('audio-publisher')).toHaveTextContent('alice');
    const player = save.closest('[data-audio-player]');
    expect(player?.querySelector('audio')).toBeTruthy();
    expect(player?.querySelector('[aria-label="Playback speed"]')).toBeTruthy();
    expect(player?.querySelector('[data-testid="audio-volume"]')).toBeTruthy();
  });

  it('mutes from the speaker and comes back to the same volume', () => {
    waitForQdnResource.mockResolvedValue(true);
    const { container } = renderPlayer();
    const audio = container.querySelector('audio')!;
    const volume = screen.getByLabelText('Volume');

    fireEvent.click(screen.getByLabelText('Mute'));
    expect(audio.muted).toBe(true);
    expect(volume).toHaveValue('0');

    fireEvent.click(screen.getByLabelText('Unmute'));
    expect(audio.muted).toBe(false);
    expect(audio.volume).toBeCloseTo(0.9);
    expect(volume).toHaveValue('0.9');
  });

  it('keeps the volume slider on phones and in a reply quote', () => {
    waitForQdnResource.mockResolvedValue(true);
    render(
      <ThemeProvider theme={createTheme()}>
        <ThemedAudioPlayer attachment={track} compact onSave={vi.fn()} />
      </ThemeProvider>
    );
    expect(screen.getByTestId('audio-volume')).toBeVisible();
    expect(screen.getByLabelText('Volume')).toBeVisible();
    expect(screen.getByLabelText('Play')).toBeVisible();
    expect(screen.getByLabelText('Seek')).toBeVisible();
    expect(screen.getByLabelText('Playback speed')).toBeVisible();
    expect(screen.getByTestId('audio-save')).toBeVisible();
    const css = [...document.styleSheets]
      .flatMap((sheet) => {
        try {
          return [...sheet.cssRules].map((rule) => rule.cssText);
        } catch {
          return [];
        }
      })
      .join('\n');
    expect(css).toContain('max-width: 1000px');
    expect(css).toContain('flex: 1 1 auto');
    expect(css).toContain('[data-compact="true"]');
    expect(css).toContain('flex: 1 1 64px');
  });

  it('attaches no source until QDN has built the file', async () => {
    let finish: (ready: boolean) => void = () => undefined;
    waitForQdnResource.mockImplementation(
      () => new Promise<boolean>((resolve) => (finish = resolve))
    );
    const { container } = renderPlayer();
    const audio = container.querySelector('audio')!;
    expect(audio.hasAttribute('src')).toBe(false);
    finish(true);
    await waitFor(() => {
      expect(audio.getAttribute('src')).toContain('/arbitrary/AUDIO/alice/song-1');
    });
  });

  it('plays a downloaded copy when the phone refuses the stream', async () => {
    waitForQdnResource.mockResolvedValue(true);
    const refused = Object.assign(new Error('no supported source'), {
      name: 'NotSupportedError',
    });
    const play = vi
      .fn()
      .mockRejectedValueOnce(refused)
      .mockRejectedValueOnce(refused)
      .mockResolvedValue(undefined);
    Object.defineProperty(HTMLMediaElement.prototype, 'play', {
      configurable: true,
      value: play,
    });
    Object.defineProperty(HTMLMediaElement.prototype, 'load', {
      configurable: true,
      value: vi.fn(),
    });
    const createObjectURL = vi.fn(() => 'blob:torq-audio');
    Object.defineProperty(URL, 'createObjectURL', {
      configurable: true,
      value: createObjectURL,
    });
    Object.defineProperty(URL, 'revokeObjectURL', {
      configurable: true,
      value: vi.fn(),
    });
    fetchQdnBlob.mockResolvedValue(new Blob(['m4a'], { type: 'audio/mp4' }));

    const { container } = render(
      <ThemeProvider theme={createTheme()}>
        <ThemedAudioPlayer
          attachment={{ ...track, service: 'FILE', filename: 'night.m4a', mimeType: 'audio/m4a' }}
        />
      </ThemeProvider>
    );
    await waitFor(() => {
      expect(container.querySelector('audio')?.getAttribute('src')).toBeTruthy();
    });
    fireEvent.click(screen.getByLabelText('Play'));

    // Two refused attempts and a download: slower on a busy test run.
    await waitFor(
      () => {
        expect(container.querySelector('audio')?.getAttribute('src')).toBe(
          'blob:torq-audio'
        );
      },
      { timeout: 4000 }
    );
    expect(fetchQdnBlob).toHaveBeenCalledWith(
      'alice',
      'FILE',
      'song-1',
      expect.objectContaining({ mimeType: 'audio/mp4' })
    );
    await waitFor(() => expect(play).toHaveBeenCalledTimes(3), {
      timeout: 4000,
    });
    expect(screen.getByLabelText('Pause')).toBeInTheDocument();
  });

  it('says so instead of showing pause at 0:00 when audio cannot play', async () => {
    waitForQdnResource.mockResolvedValue(true);
    const refused = Object.assign(new Error('no supported source'), {
      name: 'NotSupportedError',
    });
    Object.defineProperty(HTMLMediaElement.prototype, 'play', {
      configurable: true,
      value: vi.fn().mockRejectedValue(refused),
    });
    Object.defineProperty(HTMLMediaElement.prototype, 'load', {
      configurable: true,
      value: vi.fn(),
    });
    fetchQdnBlob.mockRejectedValue(new Error('Could not load that file from QDN'));

    renderPlayer();
    await waitFor(() => {
      expect(document.querySelector('audio')?.getAttribute('src')).toBeTruthy();
    });
    fireEvent.click(screen.getByLabelText('Play'));

    expect(
      await screen.findByTestId('audio-error', {}, { timeout: 4000 })
    ).toBeInTheDocument();
    expect(screen.getByLabelText('Play')).toBeInTheDocument();
  });
});
