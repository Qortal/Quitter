import { describe, expect, it } from 'vitest';
import {
  angleOf,
  handleTransform,
  moveTransform,
  pinchTransform,
  snapRotation,
  wheelTransform,
} from '../../utils/revGestures';

const start = { x: 300, y: 400, scale: 1, rotation: 0 };

describe('snapRotation', () => {
  it('pulls a nearly straight caption straight', () => {
    expect(snapRotation(1.5)).toEqual({ rotation: 0, snapped: true });
    expect(snapRotation(-2)).toEqual({ rotation: 0, snapped: true });
  });

  it('pulls a nearly sideways caption sideways', () => {
    expect(snapRotation(88.5)).toEqual({ rotation: 90, snapped: true });
    expect(snapRotation(-268.5)).toEqual({ rotation: 90, snapped: true });
  });

  it('keeps a slight tilt, so turning away from straight does not stick', () => {
    expect(snapRotation(3)).toEqual({ rotation: 3, snapped: false });
    expect(snapRotation(-2.5)).toEqual({ rotation: -2.5, snapped: false });
    expect(snapRotation(176.5)).toEqual({ rotation: 176.5, snapped: false });
  });

  it('leaves other angles alone', () => {
    expect(snapRotation(20)).toEqual({ rotation: 20, snapped: false });
  });

  it('steps in 15 degrees when asked', () => {
    expect(snapRotation(37, 15, 7.5)).toEqual({ rotation: 30, snapped: true });
  });
});

describe('moveTransform', () => {
  it('moves in stage pixels for screen pixels', () => {
    const { transform } = moveTransform(
      start,
      { x: 100, y: 100 },
      { x: 110, y: 130 },
      0.5
    );
    expect(transform).toMatchObject({ x: 320, y: 460, scale: 1, rotation: 0 });
  });

  it('snaps to the middle of the stage when close', () => {
    const result = moveTransform(
      start,
      { x: 0, y: 0 },
      { x: 118, y: 279 },
      0.5
    );
    expect(result.transform).toMatchObject({ x: 540, y: 960 });
    expect(result.snaps).toEqual({ x: true, y: true, angle: false });
  });

  it('keeps the caption on the stage', () => {
    const { transform } = moveTransform(
      start,
      { x: 0, y: 0 },
      { x: -5000, y: 9000 },
      1
    );
    expect(transform).toMatchObject({ x: 0, y: 1920 });
  });
});

describe('pinchTransform', () => {
  it('grows and turns with two fingers', () => {
    // Fingers spread to twice the distance and turn a quarter clockwise.
    const { transform, snaps } = pinchTransform(
      start,
      [
        { x: 100, y: 100 },
        { x: 200, y: 100 },
      ],
      [
        { x: 150, y: 0 },
        { x: 150, y: 200 },
      ],
      1
    );
    expect(transform.scale).toBeCloseTo(2);
    expect(transform.rotation).toBe(90);
    expect(snaps.angle).toBe(true);
    expect(transform).toMatchObject({ x: 300, y: 400 });
  });

  it('turns across the back of the circle without jumping', () => {
    const { transform } = pinchTransform(
      { ...start, rotation: 150 },
      [
        { x: 0, y: 0 },
        { x: -100, y: 1 },
      ],
      [
        { x: 0, y: 0 },
        { x: -100, y: -20 },
      ],
      1
    );
    // The fingers turned about 12 degrees, from 179 round to -169.
    expect(transform.rotation).toBeCloseTo(161.9, 0);
  });

  it('follows the fingers’ midpoint', () => {
    const { transform } = pinchTransform(
      start,
      [
        { x: 0, y: 0 },
        { x: 100, y: 0 },
      ],
      [
        { x: 50, y: 50 },
        { x: 150, y: 50 },
      ],
      0.5
    );
    expect(transform).toMatchObject({ x: 400, y: 500, scale: 1, rotation: 0 });
  });

  it('never shrinks or grows a caption past its limits', () => {
    const tiny = pinchTransform(
      start,
      [
        { x: 0, y: 0 },
        { x: 1000, y: 0 },
      ],
      [
        { x: 0, y: 0 },
        { x: 1, y: 0 },
      ],
      1
    );
    expect(tiny.transform.scale).toBe(0.2);
  });
});

describe('handleTransform', () => {
  it('turns around the centre and grows with the reach', () => {
    const center = { x: 100, y: 100 };
    const { transform } = handleTransform(
      start,
      center,
      { x: 200, y: 100 },
      { x: 100, y: 250 }
    );
    expect(angleOf(center, { x: 100, y: 250 })).toBe(90);
    expect(transform.rotation).toBe(90);
    expect(transform.scale).toBeCloseTo(1.5);
    expect(transform).toMatchObject({ x: 300, y: 400 });
  });

  it('turns in 15 degree steps with Shift', () => {
    const center = { x: 0, y: 0 };
    const { transform, snaps } = handleTransform(
      start,
      center,
      { x: 100, y: 0 },
      { x: 100, y: 40 },
      true
    );
    // atan(0.4) is about 21.8 degrees, which steps to 15.
    expect(transform.rotation).toBe(15);
    expect(snaps.angle).toBe(false);
  });
});

describe('wheelTransform', () => {
  it('grows on a wheel up and shrinks on a wheel down', () => {
    expect(wheelTransform(start, -100, false).scale).toBeGreaterThan(1);
    expect(wheelTransform(start, 100, false).scale).toBeLessThan(1);
  });

  it('turns by 5 degrees with Shift', () => {
    expect(wheelTransform(start, 100, true).rotation).toBe(5);
    expect(wheelTransform(start, -3, true).rotation).toBe(-5);
  });
});
