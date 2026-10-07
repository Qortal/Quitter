import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, fireEvent, render, screen } from '@testing-library/react';
import type { ReactNode } from 'react';
import { MemoryRouter, useNavigate } from 'react-router-dom';

vi.mock('qapp-core', () => ({
  GlobalProvider: ({ children }: { children: ReactNode }) => children,
}));

// The pages themselves don't matter here, only moving between them.
vi.mock('../styles/Layout', () => ({
  default: function Pages() {
    const navigate = useNavigate();
    return (
      <>
        <button onClick={() => navigate('/post/ann/p1')}>Open post</button>
        <button onClick={() => navigate('/')}>Home</button>
        <button onClick={() => navigate('/user/ann')}>Ann</button>
        <button onClick={() => navigate('/user/ann/likes', { replace: true })}>
          Ann's likes
        </button>
        <button onClick={() => navigate('/user/bob')}>Bob</button>
      </>
    );
  },
}));

import { AppWrapper } from '../AppWrapper';
import {
  clearRememberedFeedScroll,
  rememberFeedScroll,
} from '../utils/pageScroll';

describe('AppWrapper scroll between pages', () => {
  let root: HTMLDivElement;

  beforeEach(() => {
    clearRememberedFeedScroll();
    // Framed in Hub or GO, the page scrolls inside #root.
    root = document.createElement('div');
    root.id = 'root';
    document.body.appendChild(root);
    vi.spyOn(window, 'scrollTo').mockImplementation(() => {});
  });

  afterEach(() => {
    vi.restoreAllMocks();
    clearRememberedFeedScroll();
    root.remove();
  });

  function renderApp() {
    return render(
      <MemoryRouter initialEntries={['/']}>
        <AppWrapper />
      </MemoryRouter>,
      { container: root.appendChild(document.createElement('div')) }
    );
  }

  it('opens a post at its top, not at the feed’s offset', () => {
    renderApp();
    root.scrollTop = 2472;
    fireEvent.click(screen.getByRole('button', { name: 'Open post' }));
    expect(root.scrollTop).toBe(0);
    expect(window.scrollTo).toHaveBeenCalledWith({
      top: 0,
      left: 0,
      behavior: 'instant',
    });
  });

  it('leaves the page where it is between tabs of one profile', () => {
    renderApp();
    fireEvent.click(screen.getByRole('button', { name: 'Ann' }));
    root.scrollTop = 900;
    fireEvent.click(screen.getByRole('button', { name: "Ann's likes" }));
    expect(root.scrollTop).toBe(900);

    // Someone else's profile opens at its top.
    fireEvent.click(screen.getByRole('button', { name: 'Bob' }));
    expect(root.scrollTop).toBe(0);
  });

  it('still puts the feed back where it was', () => {
    vi.useFakeTimers();
    try {
      renderApp();
      root.scrollTop = 2472;
      rememberFeedScroll();
      fireEvent.click(screen.getByRole('button', { name: 'Open post' }));
      expect(root.scrollTop).toBe(0);
      fireEvent.click(screen.getByRole('button', { name: 'Home' }));
      act(() => {
        vi.advanceTimersByTime(100);
      });
      expect(root.scrollTop).toBe(2472);
    } finally {
      vi.useRealTimers();
    }
  });
});
