import { describe, it, expect, afterEach, vi } from 'vitest';
import {
  resetPostNavigationSuppress,
  shouldIgnorePostNavigation,
  shouldRecoverCancelledPostPress,
  suppressPostNavigation,
} from '../../utils/textSelection';

describe('shouldRecoverCancelledPostPress', () => {
  afterEach(() => {
    resetPostNavigationSuppress();
    vi.unstubAllGlobals();
  });

  it('opens when a reply render cancels a still press', () => {
    vi.stubGlobal('getSelection', () => ({
      rangeCount: 0,
      isCollapsed: true,
      toString: () => '',
    }));

    expect(
      shouldRecoverCancelledPostPress(
        { clientX: 12, clientY: 11 },
        { x: 10, y: 10 }
      )
    ).toBe(true);
    expect(
      shouldRecoverCancelledPostPress(
        { clientX: 80, clientY: 10 },
        { x: 10, y: 10 }
      )
    ).toBe(false);
  });
});

describe('shouldIgnorePostNavigation', () => {
  afterEach(() => {
    resetPostNavigationSuppress();
    vi.unstubAllGlobals();
  });

  it('lets a simple click open the post', () => {
    vi.stubGlobal('getSelection', () => ({
      rangeCount: 0,
      isCollapsed: true,
      toString: () => '',
    }));

    expect(
      shouldIgnorePostNavigation(
        { detail: 1, clientX: 10, clientY: 10 },
        {
          x: 10,
          y: 10,
        }
      )
    ).toBe(false);
  });

  it('does not open the post when text is selected', () => {
    vi.stubGlobal('getSelection', () => ({
      rangeCount: 1,
      isCollapsed: false,
      toString: () => 'copy this',
    }));

    expect(
      shouldIgnorePostNavigation(
        { detail: 1, clientX: 10, clientY: 10 },
        {
          x: 10,
          y: 10,
        }
      )
    ).toBe(true);
  });

  it('still opens the post after a small pointer shift', () => {
    vi.stubGlobal('getSelection', () => ({
      rangeCount: 0,
      isCollapsed: true,
      toString: () => '',
    }));

    expect(
      shouldIgnorePostNavigation(
        { detail: 1, clientX: 18, clientY: 12 },
        {
          x: 10,
          y: 10,
        }
      )
    ).toBe(false);
  });

  it('does not open the post after dragging to mark text', () => {
    vi.stubGlobal('getSelection', () => ({
      rangeCount: 0,
      isCollapsed: true,
      toString: () => '',
    }));

    expect(
      shouldIgnorePostNavigation(
        { detail: 1, clientX: 40, clientY: 12 },
        {
          x: 10,
          y: 10,
        }
      )
    ).toBe(true);
  });

  it('does not open the post after a reaction count tap', () => {
    vi.stubGlobal('getSelection', () => ({
      rangeCount: 0,
      isCollapsed: true,
      toString: () => '',
    }));

    suppressPostNavigation(1000);
    expect(
      shouldIgnorePostNavigation(
        { detail: 1, clientX: 10, clientY: 10 },
        {
          x: 10,
          y: 10,
        }
      )
    ).toBe(true);

    resetPostNavigationSuppress();
    const count = document.createElement('button');
    count.setAttribute('data-reaction-users', '');
    expect(
      shouldIgnorePostNavigation(
        { detail: 1, clientX: 10, clientY: 10, target: count },
        { x: 10, y: 10 }
      )
    ).toBe(true);
  });

  it('opens a quoted parent when the quote itself is the post control', () => {
    vi.stubGlobal('getSelection', () => ({
      rangeCount: 0,
      isCollapsed: true,
      toString: () => '',
    }));

    const quote = document.createElement('div');
    quote.setAttribute('data-post-control', '');
    const text = document.createElement('span');
    quote.appendChild(text);

    expect(
      shouldIgnorePostNavigation(
        { detail: 1, clientX: 10, clientY: 10, target: text },
        null,
        { controlRoot: quote }
      )
    ).toBe(false);
    expect(
      shouldIgnorePostNavigation(
        { detail: 1, clientX: 10, clientY: 10, target: text },
        null
      )
    ).toBe(true);
  });

  it('does not open the post when using the audio speed menu', () => {
    vi.stubGlobal('getSelection', () => ({
      rangeCount: 0,
      isCollapsed: true,
      toString: () => '',
    }));

    const option = document.createElement('li');
    option.setAttribute('role', 'option');
    expect(
      shouldIgnorePostNavigation(
        { detail: 1, clientX: 10, clientY: 10, target: option },
        { x: 10, y: 10 }
      )
    ).toBe(true);
  });
});
