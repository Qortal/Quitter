import { describe, it, expect } from 'vitest';
import { knockOutNearBlackPixels } from '../../utils/avatarTransparency';

describe('knockOutNearBlackPixels', () => {
  it('makes solid black pixels transparent and leaves cyan alone', () => {
    const data = new Uint8ClampedArray([0, 0, 0, 255, 0, 195, 251, 255]);

    knockOutNearBlackPixels(data);

    expect(Array.from(data.slice(0, 4))).toEqual([0, 0, 0, 0]);
    expect(Array.from(data.slice(4, 8))).toEqual([0, 195, 251, 255]);
  });

  it('softens near-black fringe instead of leaving a plate', () => {
    const data = new Uint8ClampedArray([40, 40, 40, 255]);

    knockOutNearBlackPixels(data);

    expect(data[3]).toBeGreaterThan(0);
    expect(data[3]).toBeLessThan(255);
  });
});
