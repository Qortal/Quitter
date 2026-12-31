import { describe, expect, it, vi } from 'vitest';
import type { KeyboardEvent } from 'react';
import { createTheme } from '@mui/material/styles';
import { HOVER_MEDIA, pressable, pressOnKey } from '../../styles/pressable';

describe('pressable rows', () => {
  it('keeps hover for a mouse and gives a finger a pressed state', () => {
    const styles = pressable(createTheme({ palette: { mode: 'light' } }), {
      hover: { backgroundColor: 'red' },
    });

    expect(HOVER_MEDIA).toBe('@media (hover: hover) and (pointer: fine)');
    expect(styles[HOVER_MEDIA]).toEqual({
      '&:hover': { backgroundColor: 'red' },
    });
    expect(styles['&:hover']).toBeUndefined();
    expect(styles['&:active']).toMatchObject({
      backgroundColor: 'rgba(0, 0, 0, 0.07)',
    });
    expect(styles['@media (prefers-reduced-motion: no-preference)']).toEqual({
      '&:active': { scale: '0.985' },
    });
  });

  it('uses a given pressed tint', () => {
    const styles = pressable(createTheme(), { pressedTint: 'blue' });
    expect(styles['&:active']).toMatchObject({ backgroundColor: 'blue' });
  });

  it('acts on Enter and Space from the row itself only', () => {
    const action = vi.fn();
    const handler = pressOnKey(action);
    const row = {};
    const key = (k: string, target: object = row) => {
      const event = {
        key: k,
        target,
        currentTarget: row,
        preventDefault: vi.fn(),
      };
      handler(event as unknown as KeyboardEvent<HTMLElement>);
      return event;
    };

    expect(key('Enter').preventDefault).toHaveBeenCalled();
    key(' ');
    key('a');
    key('Enter', {});
    expect(action).toHaveBeenCalledTimes(2);
  });
});
