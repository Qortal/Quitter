import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen } from '@testing-library/react';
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
        <button onClick={() => navigate('/rev/ann/r1')}>Rev link</button>
        <button onClick={() => navigate(-1)}>Back</button>
        <button onClick={() => navigate(1)}>Forward</button>
      </>
    );
  },
}));

import { AppWrapper } from '../AppWrapper';
import { forgetPagePlace } from '../utils/pagePlaces';

describe('AppWrapper scroll between pages', () => {
  let root: HTMLDivElement;

  beforeEach(() => {
    forgetPagePlace();
    // Framed in Hub or GO, the page scrolls inside #root.
    root = document.createElement('div');
    root.id = 'root';
    document.body.appendChild(root);
    vi.spyOn(window, 'scrollTo').mockImplementation(() => {});
  });

  afterEach(() => {
    vi.restoreAllMocks();
    forgetPagePlace();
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

  const press = (name: string) =>
    fireEvent.click(screen.getByRole('button', { name }));

  it('puts every page back where it was, however deep the reader went', () => {
    renderApp();
    root.scrollTop = 2472;
    press('Ann');
    expect(root.scrollTop).toBe(0);
    root.scrollTop = 900;
    press('Open post');
    root.scrollTop = 300;
    press('Bob');
    expect(root.scrollTop).toBe(0);

    press('Back');
    expect(root.scrollTop).toBe(300);
    press('Back');
    expect(root.scrollTop).toBe(900);
    press('Back');
    expect(root.scrollTop).toBe(2472);
    press('Forward');
    expect(root.scrollTop).toBe(900);
  });

  it('starts a page opened again, not returned to, at its top', () => {
    renderApp();
    press('Ann');
    root.scrollTop = 900;
    press('Bob');
    press('Ann');
    expect(root.scrollTop).toBe(0);
  });

  it('leaves Home where it is under a Rev opened from a link', () => {
    renderApp();
    root.scrollTop = 2472;
    press('Rev link');
    expect(root.scrollTop).toBe(2472);
    press('Home');
    expect(root.scrollTop).toBe(2472);
  });
});
