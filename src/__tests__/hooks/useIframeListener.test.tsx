import { describe, expect, it, vi, beforeEach, afterEach } from 'vitest';
import { renderHook, act } from '@testing-library/react';
import { MemoryRouter, useLocation } from 'react-router-dom';
import type { ReactNode } from 'react';

vi.mock('qapp-core', () => ({
  useGlobal: () => ({ auth: { name: 'bob' } }),
}));

vi.mock('react-i18next', async (importOriginal) => {
  const actual = await importOriginal<typeof import('react-i18next')>();
  return {
    ...actual,
    useTranslation: () => ({
      i18n: { changeLanguage: vi.fn() },
    }),
  };
});

vi.mock('../../i18n/i18n', () => ({
  supportedLanguages: ['en'],
}));

import { useIframe } from '../../hooks/useIframeListener';
import { resetHubLocationHistory } from '../../utils/hubLocation';

function wrapper({ children }: { children: ReactNode }) {
  return (
    <MemoryRouter initialEntries={['/']}>
      {children}
    </MemoryRouter>
  );
}

describe('useIframe', () => {
  const parent = { postMessage: vi.fn() };

  beforeEach(() => {
    resetHubLocationHistory();
    parent.postMessage.mockClear();
    vi.spyOn(window, 'parent', 'get').mockReturnValue(
      parent as unknown as Window
    );
  });

  afterEach(() => {
    resetHubLocationHistory();
    vi.restoreAllMocks();
  });

  it('does not report Hub iframe chrome query params as the app path', () => {
    function wrapperWithHubSearch({ children }: { children: ReactNode }) {
      return (
        <MemoryRouter initialEntries={['/?theme=dark&lang=en&identifier=&time=12']}>
          {children}
        </MemoryRouter>
      );
    }

    renderHook(() => useIframe(), { wrapper: wrapperWithHubSearch });

    expect(parent.postMessage).toHaveBeenCalledWith(
      expect.objectContaining({
        action: 'QDN_RESOURCE_DISPLAYED',
        path: '',
      }),
      '*'
    );
  });

  it('reports the current route to Hub and follows incoming deep paths', () => {
    const { result } = renderHook(
      () => {
        const iframe = useIframe();
        const location = useLocation();
        return { iframe, location };
      },
      { wrapper }
    );

    expect(parent.postMessage).toHaveBeenCalledWith(
      expect.objectContaining({
        action: 'QDN_RESOURCE_DISPLAYED',
        path: '',
      }),
      '*'
    );

    act(() => {
      result.current.iframe.navigate('/post/alice/POST_9');
    });

    expect(result.current.location.pathname).toBe('/post/alice/POST_9');
    expect(parent.postMessage).toHaveBeenCalledWith(
      expect.objectContaining({
        action: 'QDN_RESOURCE_DISPLAYED',
        path: '/post/alice/POST_9',
      }),
      '*'
    );

    act(() => {
      window.dispatchEvent(
        new MessageEvent('message', {
          data: {
            action: 'NAVIGATE_TO_PATH',
            path: '/render/APP/Torq/post/bob/POST_1',
          },
        })
      );
    });

    expect(result.current.location.pathname).toBe('/post/bob/POST_1');
  });
});
