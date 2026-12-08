import type React from 'react';
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { act, fireEvent, render, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { ThemeProvider, createTheme } from '@mui/material/styles';

const navigate = vi.fn();

vi.mock('react-router-dom', async () => {
  const actual = await vi.importActual<typeof import('react-router-dom')>(
    'react-router-dom'
  );
  return {
    ...actual,
    useNavigate: () => navigate,
  };
});

import { TORQ_SLOGAN, TorqBrandMark } from '../../components/TorqBrandMark';
import { fakeIntersectionObserver } from '../../test/fakeIntersectionObserver';
import { DEFAULT_TORQ_HEADLINE } from '../../data/torqHeadlines';
import {
  TORQ_HEADLINE_FADE_MS,
  TORQ_HEADLINE_ROTATE_MS,
} from '../../utils/torqHeadlines';

function renderBrand(lead?: React.ReactNode) {
  return render(
    <MemoryRouter>
      <ThemeProvider theme={createTheme()}>
        <TorqBrandMark lead={lead} />
      </ThemeProvider>
    </MemoryRouter>
  );
}

describe('TorqBrandMark', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    vi.useFakeTimers();
    Object.defineProperty(window, 'scrollTo', {
      value: vi.fn(),
      writable: true,
    });
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  it('puts the Revs row where the logo and slogan were', () => {
    renderBrand(<button type="button">New Rev</button>);

    expect(screen.queryByRole('button', { name: 'Torq home' })).toBeNull();
    expect(screen.getByRole('button', { name: 'New Rev' })).toBeInTheDocument();
    expect(
      screen.queryByRole('button', { name: DEFAULT_TORQ_HEADLINE })
    ).toBeNull();
    // Nothing keeps cycling slogans that aren't there.
    expect(vi.getTimerCount()).toBe(0);
  });

  it('navigates home when the logo is clicked and does not open the manifesto', () => {
    renderBrand();
    fireEvent.click(screen.getByRole('button', { name: 'Torq home' }));
    expect(navigate).toHaveBeenCalledWith('/');
    expect(
      screen.queryByText(
        /Every platform You have ever used was built around a center/
      )
    ).not.toBeInTheDocument();
  });

  it('shows the default slogan and opens the manifesto when it is clicked', () => {
    renderBrand();
    expect(screen.getByRole('button', { name: TORQ_SLOGAN })).toHaveTextContent(
      DEFAULT_TORQ_HEADLINE
    );

    fireEvent.click(screen.getByRole('button', { name: TORQ_SLOGAN }));

    expect(
      screen.getByText(
        /Every platform You have ever used was built around a center/
      )
    ).toBeInTheDocument();
    expect(screen.getByText(/Unmutable/)).toBeInTheDocument();
    expect(navigate).not.toHaveBeenCalled();
  });

  it('rotates to another slogan after a few seconds', () => {
    renderBrand();
    const first = screen.getByRole('button', { name: DEFAULT_TORQ_HEADLINE });
    expect(first).toBeInTheDocument();

    act(() => {
      vi.advanceTimersByTime(TORQ_HEADLINE_ROTATE_MS + TORQ_HEADLINE_FADE_MS + 50);
    });

    expect(
      screen.queryByRole('button', { name: DEFAULT_TORQ_HEADLINE })
    ).not.toBeInTheDocument();
    expect(screen.getByTestId('torq-brand').textContent).not.toBe('');
  });

  it('keeps its slogan while it is off screen or Torq is hidden', () => {
    const observer = fakeIntersectionObserver();
    try {
      renderBrand();
      const brand = screen.getByTestId('torq-brand');
      const waitOneTurn = () =>
        act(() => {
          vi.advanceTimersByTime(
            TORQ_HEADLINE_ROTATE_MS + TORQ_HEADLINE_FADE_MS + 50
          );
        });

      // Under another page, or in a Hub tab that isn't in front.
      observer.report(brand, false);
      waitOneTurn();
      expect(
        screen.getByRole('button', { name: DEFAULT_TORQ_HEADLINE })
      ).toBeInTheDocument();

      // Torq itself in the background.
      observer.report(brand, true);
      Object.defineProperty(document, 'hidden', {
        configurable: true,
        get: () => true,
      });
      act(() => {
        document.dispatchEvent(new Event('visibilitychange'));
      });
      waitOneTurn();
      expect(
        screen.getByRole('button', { name: DEFAULT_TORQ_HEADLINE })
      ).toBeInTheDocument();

      // Back in front: it turns again.
      Object.defineProperty(document, 'hidden', {
        configurable: true,
        get: () => false,
      });
      act(() => {
        document.dispatchEvent(new Event('visibilitychange'));
      });
      waitOneTurn();
      expect(
        screen.queryByRole('button', { name: DEFAULT_TORQ_HEADLINE })
      ).not.toBeInTheDocument();
    } finally {
      observer.restore();
      delete (document as { hidden?: boolean }).hidden;
    }
  });
});
