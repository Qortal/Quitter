import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, renderHook } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { Provider, createStore } from 'jotai';
import type { ReactNode } from 'react';

vi.mock('qapp-core', () => ({
  useGlobal: () => ({ auth: { name: 'bob' } }),
}));

vi.mock('react-i18next', async (importOriginal) => {
  const actual = await importOriginal<typeof import('react-i18next')>();
  return {
    ...actual,
    useTranslation: () => ({ i18n: { changeLanguage: vi.fn() } }),
  };
});

vi.mock('../../i18n/i18n', () => ({ supportedLanguages: ['en'] }));

import { useIframe } from '../../hooks/useIframeListener';
import { resetHubLocationHistory } from '../../utils/hubLocation';
import {
  OPEN_REV_COMPOSER_ACTION,
  OPEN_REV_COMPOSER_RECEIVED_ACTION,
  revComposeRequestAtom,
} from '../../state/global/revCompose';
import { fromAncestorFrame } from '../../utils/hostFrames';

describe('OPEN_REV_COMPOSER', () => {
  // GO's window on top, the frame it nests Torq in between.
  const goWindow = { postMessage: vi.fn() };
  const goFrame = { postMessage: vi.fn(), parent: goWindow };
  let store: ReturnType<typeof createStore>;

  beforeEach(() => {
    resetHubLocationHistory();
    store = createStore();
    vi.spyOn(window, 'parent', 'get').mockReturnValue(
      goFrame as unknown as Window
    );
    vi.spyOn(window, 'top', 'get').mockReturnValue(
      goWindow as unknown as Window
    );
  });

  afterEach(() => {
    resetHubLocationHistory();
    vi.restoreAllMocks();
    goWindow.postMessage.mockClear();
  });

  const listen = () =>
    renderHook(() => useIframe(), {
      wrapper: ({ children }: { children: ReactNode }) => (
        <Provider store={store}>
          <MemoryRouter initialEntries={['/']}>{children}</MemoryRouter>
        </Provider>
      ),
    });

  const send = (data: unknown, source: unknown) =>
    act(() => {
      window.dispatchEvent(
        new MessageEvent('message', {
          data,
          source: source as MessageEventSource,
        })
      );
    });

  it('knows the frames above Torq from itself and strangers', () => {
    expect(fromAncestorFrame(goWindow as unknown as Window)).toBe(true);
    expect(fromAncestorFrame(goFrame as unknown as Window)).toBe(true);
    expect(fromAncestorFrame(window)).toBe(false);
    expect(fromAncestorFrame(null)).toBe(false);
  });

  it('takes the request and the file from GO, once, and answers', () => {
    listen();
    const photo = new File(['p'], 'sunset.jpg', { type: 'image/jpeg' });
    const message = {
      action: OPEN_REV_COMPOSER_ACTION,
      requestId: 'go-7',
      file: photo,
    };
    send(message, goWindow);
    expect(store.get(revComposeRequestAtom)).toEqual({
      id: 'go-7',
      file: photo,
    });
    expect(goWindow.postMessage).toHaveBeenCalledWith(
      { action: OPEN_REV_COMPOSER_RECEIVED_ACTION, requestId: 'go-7' },
      '*'
    );

    // GO sends it again until it hears back: answered, not repeated.
    store.set(revComposeRequestAtom, null);
    send(message, goWindow);
    expect(goWindow.postMessage).toHaveBeenCalledTimes(2);
    expect(store.get(revComposeRequestAtom)).toBeNull();
  });

  it('turns away messages from anyone but the frames above', () => {
    listen();
    send({ action: OPEN_REV_COMPOSER_ACTION, requestId: 'x' }, window);
    send({ action: OPEN_REV_COMPOSER_ACTION, requestId: 'y' }, null);
    expect(store.get(revComposeRequestAtom)).toBeNull();
  });

  it('drops a file that is not a photo or video', () => {
    listen();
    send(
      {
        action: OPEN_REV_COMPOSER_ACTION,
        requestId: 'go-8',
        file: new Blob(['x'], { type: 'application/pdf' }),
      },
      goWindow
    );
    expect(store.get(revComposeRequestAtom)).toEqual({
      id: 'go-8',
      file: null,
    });
  });
});
