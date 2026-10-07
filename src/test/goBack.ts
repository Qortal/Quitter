import { act } from '@testing-library/react';

/**
 * Who sends it: GO's page, the frame GO holds Torq in, or any other window
 * (Torq itself, a frame inside it, nobody).
 */
type Sender = 'go' | 'goFrame' | MessageEventSource | null;

/**
 * Qortal GO ending Torq's full screen, as its Android Back does, so a view
 * that is still open can close too. On a phone GO holds Torq's frame inside
 * a frame of its own and tells it from its page above both, so Torq sits
 * that way while the message arrives.
 */
export function goEndsFullScreen(from: Sender = 'go'): void {
  const goPage = { postMessage() {} } as unknown as Window;
  Object.assign(goPage, { parent: goPage, top: goPage });
  const goFrame = {
    parent: goPage,
    top: goPage,
    postMessage() {},
  } as unknown as Window;
  const source = from === 'go' ? goPage : from === 'goFrame' ? goFrame : from;
  const putBack = placeWindow({ parent: goFrame, top: goPage });
  try {
    act(() => {
      window.dispatchEvent(
        new MessageEvent('message', {
          data: {
            action: 'FULL_SCREEN_CHANGED',
            requestedHandler: 'UI',
            payload: { enabled: false },
          },
          source,
        })
      );
    });
  } finally {
    putBack();
  }
}

/** Points the window's `parent` and `top` elsewhere until put back. */
function placeWindow(links: { parent: Window; top: Window }): () => void {
  const keys = ['parent', 'top'] as const;
  const saved = keys.map((key) => Object.getOwnPropertyDescriptor(window, key));
  for (const key of keys) {
    Object.defineProperty(window, key, {
      configurable: true,
      get: () => links[key],
    });
  }
  return () => {
    keys.forEach((key, at) => {
      const descriptor = saved[at];
      if (descriptor) Object.defineProperty(window, key, descriptor);
      else delete (window as unknown as Record<string, unknown>)[key];
    });
  };
}
