import { describe, expect, it } from 'vitest';
import {
  placePollVotersPanel,
  pollVotersPanelWidth,
} from '../../utils/pollVotersPanel';

describe('pollVotersPanel', () => {
  it('uses a wide card that stays inside a phone screen', () => {
    expect(pollVotersPanelWidth(390)).toBe(360);
    expect(pollVotersPanelWidth(1280)).toBe(280);
  });

  it('centers the card on a phone and flips below when there is more room', () => {
    const placed = placePollVotersPanel({
      trigger: { top: 80, left: 300, width: 48, height: 22, bottom: 102 },
      viewportWidth: 390,
      viewportHeight: 700,
      panelWidth: 366,
      panelHeight: 260,
    });

    expect(placed.placement).toBe('below');
    expect(placed.left).toBeCloseTo((390 - 366) / 2);
    expect(placed.width).toBe(366);
    expect(placed.top).toBe(110);
    expect(placed.maxHeight).toBeGreaterThan(200);
  });

  it('keeps the desktop card aligned to the avatars', () => {
    const placed = placePollVotersPanel({
      trigger: { top: 200, left: 720, width: 48, height: 22, bottom: 222 },
      viewportWidth: 1280,
      viewportHeight: 800,
      panelWidth: 280,
      panelHeight: 240,
    });

    expect(placed.placement).toBe('below');
    expect(placed.left).toBe(720 + 24 - 140);
    expect(placed.width).toBe(280);
  });

  it('opens above and clamps to the right edge on a narrow row', () => {
    const placed = placePollVotersPanel({
      trigger: { top: 520, left: 340, width: 40, height: 22, bottom: 542 },
      viewportWidth: 390,
      viewportHeight: 640,
      panelWidth: 366,
      panelHeight: 280,
    });

    expect(placed.placement).toBe('above');
    expect(placed.left + placed.width).toBeLessThanOrEqual(378);
    expect(placed.top).toBeGreaterThanOrEqual(12);
  });
});
