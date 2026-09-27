import { describe, it, expect } from 'vitest';
import { act, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { useHideOnScroll } from '../../hooks/useHideOnScroll';

function Probe({ reveal = 0 }: { reveal?: number }) {
  const hidden = useHideOnScroll(48, 6, reveal);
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

  it('hides when the hub frame scrolls the body', async () => {
    Object.defineProperty(window, 'scrollY', { configurable: true, value: 0 });
    const previous = Object.getOwnPropertyDescriptor(document.body, 'scrollTop');
    let top = 0;
    Object.defineProperty(document.body, 'scrollTop', {
      configurable: true,
      get: () => top,
    });
    try {
      render(<Probe />);
      expect(screen.getByTestId('hide')).toHaveAttribute('data-hidden', 'false');

      top = 220;
      fireEvent.scroll(document.body);
      await act(async () => {
        await new Promise((resolve) => requestAnimationFrame(resolve));
      });
      await waitFor(() => {
        expect(screen.getByTestId('hide')).toHaveAttribute('data-hidden', 'true');
      });
    } finally {
      if (previous) Object.defineProperty(document.body, 'scrollTop', previous);
      else delete (document.body as { scrollTop?: number }).scrollTop;
    }
  });

  it('hides when the framed app root scrolls', async () => {
    Object.defineProperty(window, 'scrollY', { configurable: true, value: 0 });
    const root = document.createElement('div');
    root.id = 'root';
    document.body.appendChild(root);
    let top = 0;
    Object.defineProperty(root, 'scrollTop', {
      configurable: true,
      get: () => top,
    });
    try {
      render(<Probe />);
      expect(screen.getByTestId('hide')).toHaveAttribute('data-hidden', 'false');

      top = 240;
      fireEvent.scroll(root);
      await act(async () => {
        await new Promise((resolve) => requestAnimationFrame(resolve));
      });
      await waitFor(() => {
        expect(screen.getByTestId('hide')).toHaveAttribute('data-hidden', 'true');
      });
    } finally {
      root.remove();
    }
  });

  it('shows the bar again when a new notice arrives', async () => {
    const view = render(<Probe />);
    Object.defineProperty(window, 'scrollY', { configurable: true, value: 180 });
    fireEvent.scroll(window);
    await act(async () => {
      await new Promise((resolve) => requestAnimationFrame(resolve));
    });
    await waitFor(() => {
      expect(screen.getByTestId('hide')).toHaveAttribute('data-hidden', 'true');
    });

    view.rerender(<Probe reveal={1} />);
    await waitFor(() => {
      expect(screen.getByTestId('hide')).toHaveAttribute('data-hidden', 'false');
    });
  });
});
