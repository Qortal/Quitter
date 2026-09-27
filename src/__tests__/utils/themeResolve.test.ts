import { describe, expect, it } from 'vitest';
import {
  HUB_BLUE,
  UI_THEME_HUB,
  UI_THEME_QUITTER,
  UI_THEME_WHITE,
  UI_THEME_X,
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

  it('uses the X lights-out palette and a white theme', () => {
    const x = resolveTorqTheme('dark', UI_THEME_X);
    expect(x.torq.id).toBe(UI_THEME_X);
    expect(x.palette.background.default).toBe('#000000');
    expect(x.palette.background.elevated).toBe('#16181c');
    expect(x.palette.primary.main).toBe('#1d9bf0');
    expect(x.palette.text.secondary).toBe('#71767b');
    expect(x.palette.divider).toBe('#2f3336');

    const white = resolveTorqTheme('dark', UI_THEME_WHITE);
    expect(white.torq.id).toBe(UI_THEME_WHITE);
    expect(white.palette.mode).toBe('light');
    expect(white.palette.background.default).toBe('#ffffff');
    expect(white.palette.text.primary).toBe('#111111');
  });
});
