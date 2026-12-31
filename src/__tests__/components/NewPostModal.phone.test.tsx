import { afterEach, describe, expect, it, vi } from 'vitest';
import { act, render, screen } from '@testing-library/react';
import { ThemeProvider, createTheme } from '@mui/material/styles';

vi.mock('../../components/NewPostInput', () => ({
  NewPostInput: () => <div data-testid="new-post-composer" />,
}));

vi.mock('../../components/QortalAvatar', () => ({
  QortalAvatar: () => null,
}));

vi.mock('../../components/ReplyTargetPreview', () => ({
  ReplyTargetPreview: () => null,
}));

import { NewPostModal } from '../../components/NewPostModal';

const realMatchMedia = window.matchMedia;

/** Sets the width, and returns a way to cross the breakpoint later. */
function screenWidth(phone: boolean) {
  const listeners = new Set<() => void>();
  const narrow = { now: phone };
  window.matchMedia = ((query: string) => ({
    get matches() {
      return narrow.now && query.includes('max-width: 1000px');
    },
    media: query,
    onchange: null,
    addListener() {},
    removeListener() {},
    addEventListener(_: string, listener: () => void) {
      listeners.add(listener);
    },
    removeEventListener(_: string, listener: () => void) {
      listeners.delete(listener);
    },
    dispatchEvent: () => false,
  })) as unknown as typeof window.matchMedia;
  return (next: boolean) => {
    narrow.now = next;
    act(() => listeners.forEach((listener) => listener()));
  };
}

function openComposer() {
  render(
    <ThemeProvider theme={createTheme()}>
      <NewPostModal open onClose={() => {}} onPost={() => {}} />
    </ThemeProvider>
  );
  return screen
    .getByTestId('new-post-composer')
    .closest('.MuiDialog-container') as HTMLElement;
}

describe('NewPostModal motion', () => {
  afterEach(() => {
    window.matchMedia = realMatchMedia;
  });

  it('slides the composer up from the bottom on a phone', () => {
    screenWidth(true);
    const container = openComposer();

    expect(container.style.transition).toContain(
      'transform 300ms cubic-bezier(0.22, 1, 0.36, 1)'
    );
    expect(container.style.opacity).toBe('');
  });

  it.each([true, false])(
    'keeps the draft when the width crosses the breakpoint (phone %s)',
    (phone) => {
      const resize = screenWidth(phone);
      openComposer();
      const composer = screen.getByTestId('new-post-composer');

      resize(!phone);
      expect(screen.getByTestId('new-post-composer')).toBe(composer);
      resize(phone);
      expect(screen.getByTestId('new-post-composer')).toBe(composer);
    }
  );

  it('keeps the fade on a desktop', () => {
    screenWidth(false);
    const container = openComposer();

    expect(container.style.transform).toBe('');
    expect(container.style.opacity).toBe('1');
  });
});
