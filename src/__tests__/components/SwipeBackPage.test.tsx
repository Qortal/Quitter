import { afterEach, describe, expect, it, vi } from 'vitest';
import { act, fireEvent, render, screen } from '@testing-library/react';
import { ThemeProvider, createTheme } from '@mui/material/styles';
import { SwipeBackPage } from '../../components/SwipeBackPage';
import {
  markBackSwipeArrival,
  takeBackSwipeArrival,
} from '../../utils/pageSwipe';
import { resetPostNavigationSuppress } from '../../utils/textSelection';

function page(enabled: boolean, onBack = () => {}) {
  return (
    <ThemeProvider theme={createTheme()}>
      <SwipeBackPage enabled={enabled} onBack={onBack}>
        <p data-testid="words">Notifications</p>
      </SwipeBackPage>
    </ThemeProvider>
  );
}

describe('SwipeBackPage', () => {
  const innerWidth = window.innerWidth;

  afterEach(() => {
    vi.useRealTimers();
    takeBackSwipeArrival();
    resetPostNavigationSuppress();
    delete (HTMLElement.prototype as { animate?: unknown }).animate;
    Object.defineProperty(window, 'innerWidth', {
      value: innerWidth,
      configurable: true,
    });
  });

  it('goes back when the page is swiped off to the right on a phone', () => {
    vi.useFakeTimers();
    Object.defineProperty(window, 'innerWidth', {
      value: 390,
      configurable: true,
    });
    const onBack = vi.fn();
    render(page(true, onBack));
    const sheet = screen.getByTestId('swipe-back-page');
    expect(sheet.getAttribute('data-swipe-back')).toBe('on');
    const words = screen.getByTestId('words');
    const touch = { pointerId: 1, pointerType: 'touch', isPrimary: true };
    fireEvent.pointerDown(words, { ...touch, clientX: 80, clientY: 300 });
    fireEvent.pointerMove(words, { ...touch, clientX: 160, clientY: 300 });
    fireEvent.pointerMove(words, { ...touch, clientX: 260, clientY: 300 });
    expect(sheet.getAttribute('data-swipe-back-active')).toBe('slide');
    fireEvent.pointerUp(words, { ...touch, clientX: 260, clientY: 300 });
    act(() => {
      vi.advanceTimersByTime(300);
    });
    expect(onBack).toHaveBeenCalledTimes(1);
  });

  it('stays put on a computer', () => {
    render(page(false));
    const sheet = screen.getByTestId('swipe-back-page');
    expect(sheet.hasAttribute('data-swipe-back')).toBe(false);
  });

  it('fades in when a swipe uncovered it', () => {
    const animate = vi.fn(() => ({
      finished: Promise.resolve(),
      cancel: vi.fn(),
    }));
    Object.defineProperty(HTMLElement.prototype, 'animate', {
      configurable: true,
      writable: true,
      value: animate,
    });
    markBackSwipeArrival();
    render(page(true));
    expect(animate).toHaveBeenCalledWith(
      [{ opacity: 0 }, { opacity: 1 }],
      expect.objectContaining({ duration: 180 })
    );
    // Only the page that showed next fades.
    expect(takeBackSwipeArrival()).toBe(false);
  });

  it('shows at once when it was opened any other way', () => {
    const animate = vi.fn();
    Object.defineProperty(HTMLElement.prototype, 'animate', {
      configurable: true,
      writable: true,
      value: animate,
    });
    render(page(true));
    expect(animate).not.toHaveBeenCalled();
  });
});
