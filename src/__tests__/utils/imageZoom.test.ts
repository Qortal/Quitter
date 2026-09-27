import { describe, expect, it } from 'vitest';
import {
  clampOffset,
  clampScale,
  imageTransform,
  pointerMidpoint,
  rubberBand,
  settleView,
  wheelZoomDelta,
  wheelZoomFactor,
  zoomToward,
} from '../../utils/imageZoom';

describe('imageZoom', () => {
  it('keeps the focal point still when zooming', () => {
    const origin = { x: 200, y: 200 };
    const focal = { x: 260, y: 140 };
    const next = zoomToward({ scale: 1, x: 0, y: 0 }, 2, focal, origin);
    expect(next.scale).toBe(2);
    expect(next.x).toBeCloseTo(-60);
    expect(next.y).toBeCloseTo(60);
  });

  it('rubber-bands past the min and max, then settle clamps', () => {
    expect(rubberBand(6, 1, 5)).toBeGreaterThan(5);
    expect(rubberBand(6, 1, 5)).toBeLessThan(6);
    expect(
      settleView({ scale: 6, x: 400, y: 0 }, { width: 400, height: 400 }).scale
    ).toBe(5);
  });

  it('resets pan when settled at 1x', () => {
    expect(
      clampOffset({ scale: 1, x: 40, y: -20 }, { width: 300, height: 300 })
    ).toEqual({
      scale: 1,
      x: 0,
      y: 0,
    });
  });

  it('uses stronger wheel scaling for trackpad pinch', () => {
    expect(wheelZoomFactor(80, true)).toBeLessThan(wheelZoomFactor(80, false));
    expect(
      wheelZoomDelta({ deltaX: 0, deltaY: -80, ctrlKey: true }).pinchGesture
    ).toBe(true);
    expect(
      wheelZoomDelta({ deltaX: 0, deltaY: -80, ctrlKey: true }).factor
    ).toBeGreaterThan(1);
    expect(
      wheelZoomDelta({ deltaX: 0, deltaY: -100 * Math.LN2, ctrlKey: true })
        .factor
    ).toBeCloseTo(2);
    expect(
      wheelZoomDelta({ deltaX: 0, deltaY: -1, deltaMode: 1, ctrlKey: true })
        .factor
    ).toBeGreaterThan(1);
    expect(clampScale(0.2)).toBe(1);
    expect(pointerMidpoint({ x: 0, y: 0 }, { x: 10, y: 10 })).toEqual({
      x: 5,
      y: 5,
    });
    expect(imageTransform({ scale: 2, x: 3, y: 4 })).toBe(
      'translate3d(3px, 4px, 0) scale(2)'
    );
  });
});
