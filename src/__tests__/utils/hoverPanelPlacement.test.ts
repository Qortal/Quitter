import { describe, it, expect } from 'vitest';
import { placeHoverPanel } from '../../utils/hoverPanelPlacement';

const view = { top: 64, bottom: 800 };

describe('placeHoverPanel', () => {
  it('opens above when the panel fits there', () => {
    expect(placeHoverPanel({ top: 500, bottom: 530 }, 320, view, 10)).toEqual({
      below: false,
    });
  });

  it('drops below when the top bars would cut it', () => {
    expect(placeHoverPanel({ top: 180, bottom: 210 }, 320, view, 10)).toEqual({
      below: true,
    });
  });

  it('stays above when there is even less room below', () => {
    expect(
      placeHoverPanel(
        { top: 300, bottom: 330 },
        320,
        { top: 64, bottom: 500 },
        10
      )
    ).toEqual({ below: false, maxHeight: 218 });
  });

  it('caps a panel taller than either side so its list scrolls', () => {
    expect(
      placeHoverPanel(
        { top: 200, bottom: 230 },
        600,
        { top: 0, bottom: 600 },
        10
      )
    ).toEqual({ below: true, maxHeight: 352 });
  });
});
