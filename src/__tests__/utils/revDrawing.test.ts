import { describe, expect, it } from 'vitest';
import { addStrokePoint, hasVisibleStrokes } from '../../utils/revDrawing';

describe('revDrawing', () => {
  it('skips points too close to the last one', () => {
    let points = addStrokePoint([], 10, 10);
    points = addStrokePoint(points, 10.5, 10.5);
    points = addStrokePoint(points, 20, 10);
    expect(points).toEqual([10, 10, 20, 10]);
  });

  it('has nothing to show when every stroke is the eraser', () => {
    const stroke = { color: '#fff', size: 10, points: [0, 0, 5, 5] };
    expect(hasVisibleStrokes([])).toBe(false);
    expect(hasVisibleStrokes([{ ...stroke, brush: 'eraser' }])).toBe(false);
    expect(
      hasVisibleStrokes([
        { ...stroke, brush: 'pen' },
        { ...stroke, brush: 'eraser' },
      ])
    ).toBe(true);
  });
});
