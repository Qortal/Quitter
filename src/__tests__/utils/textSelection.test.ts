import { describe, it, expect, afterEach, vi } from 'vitest';
import {
  resetPostNavigationSuppress,
  shouldIgnorePostNavigation,
  suppressPostNavigation,
} from '../../utils/textSelection';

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
      shouldIgnorePostNavigation({ detail: 1, clientX: 10, clientY: 10 }, {
        x: 10,
        y: 10,
      })
    ).toBe(false);
  });

  it('does not open the post when text is selected', () => {
    vi.stubGlobal('getSelection', () => ({
      rangeCount: 1,
      isCollapsed: false,
      toString: () => 'copy this',
    }));

    expect(
      shouldIgnorePostNavigation({ detail: 1, clientX: 10, clientY: 10 }, {
        x: 10,
        y: 10,
      })
    ).toBe(true);
  });

  it('does not open the post after dragging to mark text', () => {
    vi.stubGlobal('getSelection', () => ({
      rangeCount: 0,
      isCollapsed: true,
      toString: () => '',
    }));

    expect(
      shouldIgnorePostNavigation({ detail: 1, clientX: 40, clientY: 12 }, {
        x: 10,
        y: 10,
      })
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
      shouldIgnorePostNavigation({ detail: 1, clientX: 10, clientY: 10 }, {
        x: 10,
        y: 10,
      })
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
});
