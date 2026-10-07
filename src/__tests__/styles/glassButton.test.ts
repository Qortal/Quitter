import { describe, expect, it } from 'vitest';
import { createTheme } from '@mui/material/styles';
import { decomposeColor } from '@mui/system';
import {
  floatingEntrance,
  floatingMotion,
  glassButton,
} from '../../styles/glassButton';
import { HOVER_MEDIA } from '../../styles/pressable';
import {
  resolveTorqTheme,
  UI_THEME_HUB,
  UI_THEME_QUITTER,
  UI_THEME_WHITE,
  UI_THEME_X,
} from '../../styles/theme/theme';

const REDUCED = '@media (prefers-reduced-motion: reduce)';

function opaque(color: string): boolean {
  const { type, values } = decomposeColor(color);
  return !type.endsWith('a') || values[3] === 1;
}

describe('glassButton', () => {
  it('is solid in every theme, light and dark, plain and accented', () => {
    for (const ui of [
      UI_THEME_QUITTER,
      UI_THEME_HUB,
      UI_THEME_X,
      UI_THEME_WHITE,
    ]) {
      for (const mode of ['light', 'dark'] as const) {
        const theme = resolveTorqTheme(mode, ui);
        for (const accent of [false, true]) {
          const styles = glassButton(theme, accent);
          const label = `${ui} ${mode}${accent ? ' accent' : ''}`;
          expect(opaque(styles.backgroundColor), label).toBe(true);
          expect(opaque(styles['&:hover'].backgroundColor), label).toBe(true);
          expect(
            opaque(styles[HOVER_MEDIA]['&:hover'].backgroundColor),
            label
          ).toBe(true);
          expect(styles).not.toHaveProperty('backdropFilter');
        }
      }
    }
  });

  it('keeps its fill under a touch hover and tints only for a mouse', () => {
    const styles = glassButton(createTheme(), true);
    expect(styles.backgroundColor).toBe('rgb(218, 233, 248)');
    expect(styles['&:hover']).toEqual({
      backgroundColor: 'rgb(218, 233, 248)',
    });
    expect(styles[HOVER_MEDIA]).toEqual({
      '&:hover': { backgroundColor: 'rgb(204, 225, 245)' },
    });
  });
});

describe('floatingMotion', () => {
  it('fades and shrinks a hidden button where it rests, out of reach', () => {
    expect(floatingMotion(false)).toMatchObject({
      opacity: 0,
      visibility: 'hidden',
      pointerEvents: 'none',
      transform: 'translate3d(0, 14px, 0) scale(0.82)',
    });
    expect(floatingMotion(false, { rest: 'translateY(64px)' }).transform).toBe(
      'translateY(64px) translate3d(0, 14px, 0) scale(0.82)'
    );
  });

  it('shows after its delay, and hides at once, all together', () => {
    const shown = floatingMotion(true, { delayMs: 80 });
    expect(shown).toMatchObject({
      opacity: 1,
      visibility: 'visible',
      pointerEvents: 'auto',
      transform: 'none',
    });
    expect(shown.transition).toContain(
      'transform 260ms cubic-bezier(0.2, 0.9, 0.25, 1) 80ms'
    );
    expect(shown.transition).toContain('visibility 0s linear 80ms');

    const hidden = floatingMotion(false, { delayMs: 80 });
    expect(hidden.transition).toContain(
      'transform 180ms cubic-bezier(0.4, 0, 1, 1),'
    );
    // Stays visible until it has faded.
    expect(hidden.transition).toContain('visibility 0s linear 180ms');
    expect(floatingMotion(false, { instant: true }).transition).toBe('none');
  });

  it('only fades for reduced motion', () => {
    expect(floatingMotion(false)[REDUCED]).toMatchObject({ transform: 'none' });
    expect(
      floatingMotion(true, { rest: 'translateY(64px)' })[REDUCED]
    ).toMatchObject({ transform: 'translateY(64px)' });
    expect(floatingEntrance(40)[REDUCED]).toEqual({ animation: 'none' });
  });
});
