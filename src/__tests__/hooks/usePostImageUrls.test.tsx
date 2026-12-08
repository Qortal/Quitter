import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { renderHook } from '@testing-library/react';
import { usePostImageUrls } from '../../hooks/usePostImageUrls';
import { resetPostImageObjectUrls } from '../../utils/postImageObjectUrls';
import { inlinePostImage } from '../../utils/postImageUrl';

// The first bytes of a PNG and of a JPEG, in base64.
const PNG = 'iVBORw0KGgoAAAANSUhEUgAAAAEAAAAB';
const JPEG = '/9j/4AAQSkZJRgABAQAAAQABAAD/2wBD';

describe('usePostImageUrls', () => {
  let made: Blob[];
  const create = vi.fn((blob: Blob) => {
    made.push(blob);
    return `blob:torq/${made.length}`;
  });
  const revoke = vi.fn();
  const original = {
    create: URL.createObjectURL,
    revoke: URL.revokeObjectURL,
  };

  beforeEach(() => {
    vi.useFakeTimers();
    made = [];
    create.mockClear();
    revoke.mockClear();
    URL.createObjectURL = create as typeof URL.createObjectURL;
    URL.revokeObjectURL = revoke as typeof URL.revokeObjectURL;
  });

  afterEach(() => {
    resetPostImageObjectUrls();
    URL.createObjectURL = original.create;
    URL.revokeObjectURL = original.revoke;
    vi.useRealTimers();
  });

  it('shows a picture stored in the post through one shared blob: URL', () => {
    const images = [{ src: PNG }, JPEG, '/arbitrary/IMAGE/ann/photo-1'];
    const first = renderHook(() => usePostImageUrls(images));
    const second = renderHook(() => usePostImageUrls([PNG]));

    expect(first.result.current).toEqual([
      'blob:torq/1',
      'blob:torq/2',
      '/arbitrary/IMAGE/ann/photo-1',
    ]);
    expect(second.result.current).toEqual(['blob:torq/1']);
    expect(made.map((blob) => blob.type)).toEqual(['image/png', 'image/jpeg']);
    expect(made[0].size).toBe(24);
  });

  it('lets a picture go a minute after the last card showing it leaves', () => {
    const images = [PNG];
    const first = renderHook(() => usePostImageUrls(images));
    const second = renderHook(() => usePostImageUrls(images));

    first.unmount();
    vi.advanceTimersByTime(120_000);
    expect(revoke).not.toHaveBeenCalled();

    second.unmount();
    vi.advanceTimersByTime(30_000);
    // Back within the minute: the same URL, nothing made again.
    const again = renderHook(() => usePostImageUrls(images));
    expect(again.result.current).toEqual(['blob:torq/1']);
    expect(create).toHaveBeenCalledTimes(1);

    again.unmount();
    vi.advanceTimersByTime(60_000);
    expect(revoke).toHaveBeenCalledWith('blob:torq/1');
  });

  it('keeps data: URLs where blob: URLs cannot be made', () => {
    URL.createObjectURL = undefined as unknown as typeof URL.createObjectURL;
    const { result } = renderHook(() => usePostImageUrls([PNG]));
    expect(result.current).toEqual([`data:image/png;base64,${PNG}`]);
  });

  it('reads base64 inside a data: URL too, and leaves other URLs alone', () => {
    expect(inlinePostImage(`data:image/webp;base64,${PNG}`)).toEqual({
      source: `data:image/webp;base64,${PNG}`,
      base64: PNG,
      mime: 'image/webp',
    });
    expect(inlinePostImage('data:image/svg+xml,<svg/>')).toBeNull();
    expect(inlinePostImage('https://example.com/a.png')).toBeNull();
    expect(inlinePostImage(`${JPEG}\n`)?.mime).toBe('image/jpeg');
  });
});
