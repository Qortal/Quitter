import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, renderHook } from '@testing-library/react';
import {
  QORTAL_FULL_SCREEN_ECHO_MS,
  QORTAL_FULL_SCREEN_RELEASE_MS,
  resetQortalFullScreen,
  setQortalFullScreen,
  useQortalFullScreen,
} from '../../hooks/useQortalFullScreen';
import { goEndsFullScreen } from '../../test/goBack';

const qortalRequest = vi.fn();

function touchScreen(touch: boolean) {
  vi.spyOn(window, 'matchMedia').mockImplementation(
    (query: string) =>
      ({
        matches: touch && query.includes('coarse'),
        media: query,
        addEventListener() {},
        removeEventListener() {},
      }) as unknown as MediaQueryList
  );
}

function fullScreenCalls() {
  return qortalRequest.mock.calls
    .map(([call]) => call as { action?: string; enabled?: boolean })
    .filter((call) => call.action === 'SET_FULL_SCREEN')
    .map((call) => call.enabled);
}

function settle() {
  act(() => {
    vi.advanceTimersByTime(QORTAL_FULL_SCREEN_RELEASE_MS + 10);
  });
}

function nextFrame() {
  act(() => {
    vi.advanceTimersByTime(20);
  });
}

describe('useQortalFullScreen', () => {
  beforeEach(() => {
    vi.useFakeTimers();
    resetQortalFullScreen();
    qortalRequest.mockReset();
    qortalRequest.mockResolvedValue(true);
    vi.stubGlobal('qortalRequest', qortalRequest);
  });

  afterEach(() => {
    resetQortalFullScreen();
    vi.useRealTimers();
    vi.restoreAllMocks();
    vi.unstubAllGlobals();
  });

  it('goes full screen on a phone in GO, and back after', () => {
    touchScreen(true);
    const { rerender, unmount } = renderHook(
      ({ active }) => useQortalFullScreen(active),
      { initialProps: { active: true } }
    );
    expect(fullScreenCalls()).toEqual([true]);
    rerender({ active: false });
    settle();
    expect(fullScreenCalls()).toEqual([true, false]);
    unmount();
    settle();
    expect(fullScreenCalls()).toEqual([true, false]);
  });

  it('stays full screen until the last of several views closes', () => {
    touchScreen(true);
    // A Rev, then a photo opened from inside it.
    const rev = renderHook(() => useQortalFullScreen(true));
    const photo = renderHook(() => useQortalFullScreen(true));
    expect(fullScreenCalls()).toEqual([true]);
    photo.unmount();
    settle();
    expect(fullScreenCalls()).toEqual([true]);
    rev.unmount();
    settle();
    expect(fullScreenCalls()).toEqual([true, false]);
  });

  it('does not flicker when one view closes as another opens', () => {
    touchScreen(true);
    const article = renderHook(() => useQortalFullScreen(true));
    article.unmount();
    const document = renderHook(() => useQortalFullScreen(true));
    settle();
    expect(fullScreenCalls()).toEqual([true]);
    document.unmount();
    settle();
    expect(fullScreenCalls()).toEqual([true, false]);
  });

  it('closes the newest view on Android Back, then the one under it', () => {
    touchScreen(true);
    // A Rev, then a photo opened from inside it.
    const closeRev = vi.fn();
    const closePhoto = vi.fn();
    const rev = renderHook(() => useQortalFullScreen(true, closeRev));
    const photo = renderHook(() => useQortalFullScreen(true, closePhoto));

    goEndsFullScreen();
    expect(closePhoto).toHaveBeenCalledOnce();
    expect(closeRev).not.toHaveBeenCalled();
    // The Rev under the photo gets the whole screen back.
    nextFrame();
    expect(fullScreenCalls()).toEqual([true, true]);

    photo.unmount();
    settle();
    goEndsFullScreen();
    expect(closeRev).toHaveBeenCalledOnce();
    expect(closePhoto).toHaveBeenCalledOnce();
    nextFrame();
    rev.unmount();
    settle();
    // GO has already ended it.
    expect(fullScreenCalls()).toEqual([true, true]);
  });

  it('asks again for the next view after Back, or for one that stays', () => {
    touchScreen(true);
    const close = vi.fn();
    const first = renderHook(() => useQortalFullScreen(true, close));
    goEndsFullScreen();
    expect(close).toHaveBeenCalledOnce();
    first.unmount();
    settle();
    expect(fullScreenCalls()).toEqual([true]);

    const next = renderHook(() => useQortalFullScreen(true));
    expect(fullScreenCalls()).toEqual([true, true]);
    next.unmount();
    settle();
    expect(fullScreenCalls()).toEqual([true, true, false]);

    // An editor that asks before closing stays, and wants it back.
    qortalRequest.mockClear();
    act(() => {
      vi.advanceTimersByTime(QORTAL_FULL_SCREEN_ECHO_MS);
    });
    const editor = renderHook(() =>
      useQortalFullScreen(true, () => editor.result.current())
    );
    goEndsFullScreen();
    nextFrame();
    expect(fullScreenCalls()).toEqual([true, true]);
    goEndsFullScreen();
    nextFrame();
    expect(fullScreenCalls()).toEqual([true, true, true]);

    // Not once it has closed.
    const keep = editor.result.current;
    editor.unmount();
    keep();
    settle();
    expect(fullScreenCalls()).toEqual([true, true, true, false]);
  });

  it('ignores GO when nothing wants full screen', () => {
    touchScreen(true);
    const close = vi.fn();
    const view = renderHook(() => useQortalFullScreen(true, close));
    view.unmount();
    settle();
    act(() => {
      vi.advanceTimersByTime(QORTAL_FULL_SCREEN_ECHO_MS);
    });
    goEndsFullScreen();
    expect(close).not.toHaveBeenCalled();
  });

  it('listens only to the windows above it', () => {
    touchScreen(true);
    // A Rev, then a photo opened from inside it.
    const closeRev = vi.fn();
    const closePhoto = vi.fn();
    renderHook(() => useQortalFullScreen(true, closeRev));
    renderHook(() => useQortalFullScreen(true, closePhoto));
    goEndsFullScreen(null);
    goEndsFullScreen(window);
    // A frame inside Torq, such as an embedded app.
    goEndsFullScreen({ parent: window } as unknown as Window);
    expect(closePhoto).not.toHaveBeenCalled();

    // GO's page, above the frame GO holds Torq in, as on a real phone.
    goEndsFullScreen();
    expect(closePhoto).toHaveBeenCalledOnce();
    // Torq's direct parent counts too.
    goEndsFullScreen('goFrame');
    expect(closeRev).toHaveBeenCalledOnce();
  });

  it('does not take GO’s answer to its own release for Back', () => {
    touchScreen(true);
    const closeArticle = vi.fn();
    const closePhoto = vi.fn();
    const article = renderHook(() => useQortalFullScreen(true, closeArticle));
    article.unmount();
    settle();
    expect(fullScreenCalls()).toEqual([true, false]);
    // A photo opens before GO's answer arrives.
    const photo = renderHook(() => useQortalFullScreen(true, closePhoto));
    expect(fullScreenCalls()).toEqual([true, false, true]);
    goEndsFullScreen();
    expect(closePhoto).not.toHaveBeenCalled();
    // Back after that still closes it.
    goEndsFullScreen();
    expect(closePhoto).toHaveBeenCalledOnce();
    photo.unmount();
    settle();
    expect(closeArticle).not.toHaveBeenCalled();
  });

  it('takes Back for Back once the answer is overdue', () => {
    touchScreen(true);
    const close = vi.fn();
    const article = renderHook(() => useQortalFullScreen(true));
    article.unmount();
    settle();
    act(() => {
      vi.advanceTimersByTime(QORTAL_FULL_SCREEN_ECHO_MS);
    });
    renderHook(() => useQortalFullScreen(true, close));
    goEndsFullScreen();
    expect(close).toHaveBeenCalledOnce();
  });

  it('leaves a desktop as it is', () => {
    touchScreen(false);
    const close = vi.fn();
    const { unmount } = renderHook(() => useQortalFullScreen(true, close));
    goEndsFullScreen();
    expect(close).not.toHaveBeenCalled();
    unmount();
    settle();
    expect(qortalRequest).not.toHaveBeenCalled();
  });

  it('never waits for a GO that does not answer, or minds a refusal', async () => {
    qortalRequest.mockReturnValueOnce(new Promise(() => undefined));
    expect(() => setQortalFullScreen(true)).not.toThrow();
    qortalRequest.mockRejectedValueOnce(new Error('Unknown action'));
    expect(() => setQortalFullScreen(false)).not.toThrow();
    // A refusal is caught, not left unhandled.
    await Promise.resolve();
    qortalRequest.mockImplementationOnce(() => {
      throw new Error('Not available');
    });
    expect(() => setQortalFullScreen(true)).not.toThrow();
  });

  it('does nothing outside Qortal', () => {
    vi.unstubAllGlobals();
    touchScreen(true);
    expect(() => setQortalFullScreen(true)).not.toThrow();
    expect(qortalRequest).not.toHaveBeenCalled();
  });
});
