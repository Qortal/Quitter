import { describe, expect, it } from 'vitest';
import {
  MAX_CANVAS_PIXELS,
  PDF_ZOOM_STEPS,
  canvasPixelRatio,
  scrollAfterZoom,
  stepZoom,
} from '../../utils/documentZoom';

describe('documentZoom', () => {
  it('steps from odd pinch values to the next preset', () => {
    expect(stepZoom(100, 1, PDF_ZOOM_STEPS)).toBe(125);
    expect(stepZoom(137, 1, PDF_ZOOM_STEPS)).toBe(150);
    expect(stepZoom(137, -1, PDF_ZOOM_STEPS)).toBe(125);
    expect(stepZoom(400, 1, PDF_ZOOM_STEPS)).toBe(400);
    expect(stepZoom(50, -1, PDF_ZOOM_STEPS)).toBe(50);
  });

  it('draws at the screen density until the canvas gets too big', () => {
    expect(canvasPixelRatio(360, 500, 3)).toBe(3);
    expect(canvasPixelRatio(360, 500, 0)).toBe(1);
    const ratio = canvasPixelRatio(1440, 2000, 3);
    expect(ratio).toBeLessThan(3);
    expect(1440 * ratio * 2000 * ratio).toBeLessThanOrEqual(
      MAX_CANVAS_PIXELS + 1
    );
  });

  it('keeps the spot under the fingers in place', () => {
    // 100px scrolled, fingers 50px down: that spot is 150px into the page.
    // At double size it is 300px in, so 250px must be scrolled away.
    expect(scrollAfterZoom(100, 50, 2)).toBe(250);
    expect(scrollAfterZoom(0, 10, 0.5)).toBe(0);
  });
});
