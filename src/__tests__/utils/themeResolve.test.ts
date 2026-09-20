import { describe, expect, it } from 'vitest';
import {
  HUB_BLUE,
  UI_THEME_HUB,
  UI_THEME_QUITTER,
  resolveTorqTheme,
} from '../../styles/theme/theme';

describe('resolveTorqTheme', () => {
  it('defaults to Hub 3.0', () => {
    expect(resolveTorqTheme('dark').torq.id).toBe(UI_THEME_HUB);
  });

  it('keeps the Quitter charcoal and Twitter blue', () => {
    const theme = resolveTorqTheme('dark', UI_THEME_QUITTER);
    expect(theme.torq.id).toBe(UI_THEME_QUITTER);
    expect(theme.palette.background.default).toBe('#15202b');
    expect(theme.palette.primary.main).toBe('#1d9bf0');
    expect(theme.shape.borderRadius).toBe(16);
  });

  it('uses Hub 3.0 chat surfaces and soft blue', () => {
    const dark = resolveTorqTheme('dark', UI_THEME_HUB);
    expect(dark.torq.id).toBe(UI_THEME_HUB);
    expect(dark.palette.background.default).toBe('#0E0F14');
    expect(dark.palette.background.paper).toBe('#1D1F27');
    expect(dark.palette.primary.main).toBe(HUB_BLUE.primary);
    expect(dark.shape.borderRadius).toBe(8);

    const light = resolveTorqTheme('light', UI_THEME_HUB);
    expect(light.palette.background.default).toBe('#DDD6CA');
    expect(light.palette.background.paper).toBe('#F6F2EA');
  });
});
