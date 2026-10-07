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

  function lastHistory() {
    const reports = parent.postMessage.mock.calls
      .map(([message]) => message)
      .filter((message) => message.action === 'NAVIGATION_HISTORY');
    return reports[reports.length - 1]?.payload;
  }

  /** Hub's or GO's Back: it names the entry, then asks for its path. */
  function hubBack(currentIndex: number, path: string) {
    act(() => {
      window.dispatchEvent(
        new MessageEvent('message', {
          data: { action: 'PERFORMING_NON_MANUAL', currentIndex },
        })
      );
      window.dispatchEvent(
        new MessageEvent('message', {
          data: { action: 'NAVIGATE_TO_PATH', path },
        })
      );
    });
  }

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

  it('swaps the Back step for a replace instead of adding one', () => {
    const { result } = renderHook(() => useIframe(), { wrapper });

    act(() => {
      result.current.navigate('/user/alice');
    });
    act(() => {
      // Swiping to the next profile tab.
      result.current.navigate('/user/alice/replies', { replace: true });
    });

    expect(lastHistory()).toMatchObject({
      customQDNHistoryPaths: ['', '/user/alice/replies'],
      currentIndex: 1,
    });

    act(() => {
      result.current.navigate('/post/alice/POST_9');
    });
    expect(lastHistory()).toMatchObject({
      customQDNHistoryPaths: ['', '/user/alice/replies', '/post/alice/POST_9'],
      currentIndex: 2,
    });
  });

  it('continues from the entry Hub or GO went Back to', () => {
    const { result } = renderHook(() => useIframe(), { wrapper });

    // A Rev from a notification, left through its author.
    act(() => {
      result.current.navigate('/notifications');
    });
    act(() => {
      result.current.navigate('/rev/alice/REV_1');
    });
    act(() => {
      result.current.navigate('/user/alice');
    });
    hubBack(2, '/rev/alice/REV_1');
    act(() => {
      // The Rev closes.
      result.current.navigate('/', { replace: true });
    });

    expect(lastHistory()).toMatchObject({
      customQDNHistoryPaths: ['', '/notifications', ''],
      currentIndex: 2,
    });
  });

  it('still records the next page after Back to the page on screen', () => {
    const { result } = renderHook(() => useIframe(), { wrapper });

    act(() => {
      result.current.navigate('/user/alice');
    });
    hubBack(1, '/user/alice');
    act(() => {
      result.current.navigate('/post/alice/POST_9');
    });

    expect(lastHistory()).toMatchObject({
      customQDNHistoryPaths: ['', '/user/alice', '/post/alice/POST_9'],
      currentIndex: 2,
    });
  });
});
