import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { createTheme } from '@mui/material/styles';
import { closeButtonStyles } from '../../styles/theme/theme';

function componentFiles(dir: string): string[] {
  return readdirSync(dir).flatMap((entry) => {
    const path = join(dir, entry);
    if (statSync(path).isDirectory()) return componentFiles(path);
    return path.endsWith('.tsx') ? [path] : [];
  });
}

describe('close buttons', () => {
  it('gives every × in the app the create-post hover animation', () => {
    for (const file of componentFiles('src/components')) {
      const source = readFileSync(file, 'utf8');
      const crosses = source.match(/<CloseIcon\b/g)?.length ?? 0;
      const marked =
        source.match(/data-close-x="(plain|solid|icon)"/g)?.length ?? 0;
      expect({ file, marked }).toEqual({ file, marked: crosses });
    }
  });

  it('turns the × and tints its button red on hover', () => {
    const dark = closeButtonStyles(createTheme({ palette: { mode: 'dark' } }));
    const light = closeButtonStyles(
      createTheme({ palette: { mode: 'light' } })
    );
    const hover = dark['@media (hover: hover)'];

    expect(hover['[data-close-x]:not(:disabled):hover > svg']).toEqual({
      transform: 'rotate(90deg)',
    });
    expect(hover['[data-close-x="plain"]:not(:disabled):hover']).toEqual({
      scale: '1.1',
      backgroundColor: 'rgba(239, 68, 68, 0.2)',
    });
    expect(
      light['@media (hover: hover)'][
        '[data-close-x="plain"]:not(:disabled):hover'
      ].backgroundColor
    ).toBe('rgba(239, 68, 68, 0.1)');
    expect(hover['[data-close-x="solid"]:not(:disabled):hover']).toMatchObject({
      color: '#fff',
      backgroundColor: 'rgba(239, 68, 68, 0.9)',
    });
  });
});
