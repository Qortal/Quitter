import { describe, expect, it } from 'vitest';
import { videoFrameLayout, videoOrientation } from '../../utils/videoFrame';

describe('video frames', () => {
  it('treats a taller frame as vertical', () => {
    expect(videoOrientation(1080, 1920)).toBe('vertical');
    expect(videoOrientation(1920, 1080)).toBe('horizontal');
    expect(videoOrientation(1080, 1080)).toBe('horizontal');
  });

  it('keeps portrait videos in a narrow column and landscape videos full width', () => {
    const portrait = videoFrameLayout('vertical', 'post', {
      width: 1080,
      height: 1920,
    });
    const landscape = videoFrameLayout('horizontal', 'post', {
      width: 1920,
      height: 1080,
    });

    expect(portrait.frame.aspectRatio).toBe('1080 / 1920');
    expect(portrait.shell.width).toContain(String(1080 / 1920));
    expect(portrait.root.justifyContent).toBe('center');
    expect(portrait.root.marginLeft).toContain('--torq-avatar-gutter');
    expect(landscape.shell.width).toBe('100%');
    expect(landscape.root.marginLeft).toBeUndefined();
    expect(landscape.frame.aspectRatio).toBe('1920 / 1080');
    expect(landscape.frame.maxHeight).toBe('480px');
  });

  it('uses a smaller quote frame', () => {
    const portrait = videoFrameLayout('vertical', 'quote');
    const landscape = videoFrameLayout('horizontal', 'quote');
    expect(portrait.shell.width).toBe('min(100%, 160px)');
    expect(portrait.frame.aspectRatio).toBe('9 / 16');
    expect(landscape.shell.width).toBe('100%');
    expect(landscape.frame.maxHeight).toBe('168px');
  });
});