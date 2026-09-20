import { describe, it, expect } from 'vitest';
import { act, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { useHideOnScroll } from '../../hooks/useHideOnScroll';

function Probe() {
  const hidden = useHideOnScroll();
  return <div data-testid="hide" data-hidden={hidden} />;
}

describe('useHideOnScroll', () => {
  it('hides after scrolling down and shows again near the top', async () => {
    render(<Probe />);
    const probe = screen.getByTestId('hide');
    expect(probe).toHaveAttribute('data-hidden', 'false');

    Object.defineProperty(window, 'scrollY', { configurable: true, value: 180 });
    fireEvent.scroll(window);
    await act(async () => {
      await new Promise((resolve) => requestAnimationFrame(resolve));
    });
    await waitFor(() => {
      expect(probe).toHaveAttribute('data-hidden', 'true');
    });

    Object.defineProperty(window, 'scrollY', { configurable: true, value: 20 });
    fireEvent.scroll(window);
    await act(async () => {
      await new Promise((resolve) => requestAnimationFrame(resolve));
    });
    await waitFor(() => {
      expect(probe).toHaveAttribute('data-hidden', 'false');
    });
  });
});
