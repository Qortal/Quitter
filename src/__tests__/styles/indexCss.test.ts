import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

// Vitest empties CSS imports, even with ?raw, so read the file itself.
const { readFileSync } = await vi.importActual<{
  readFileSync: (path: string, encoding: 'utf8') => string;
}>('node:fs');
const indexCss = readFileSync('src/index.css', 'utf8');

/** What an unpainted box reports: the colour behind it shows through. */
const UNPAINTED = ['', 'transparent', 'rgba(0, 0, 0, 0)'];

describe('index.css before React mounts', () => {
  let style: HTMLStyleElement;
  let root: HTMLDivElement;

  beforeEach(() => {
    style = document.createElement('style');
    style.textContent = indexCss;
    document.head.appendChild(style);
    root = document.createElement('div');
    root.id = 'root';
    document.body.appendChild(root);
  });

  afterEach(() => {
    style.remove();
    root.remove();
    document.documentElement.removeAttribute('data-theme');
    document.documentElement.classList.remove('torq-framed');
  });

  it.each(['light', 'dark'])(
    'leaves the empty #root clear so the boot colour shows (%s)',
    (mode) => {
      document.documentElement.setAttribute('data-theme', mode);
      // The boot script paints html and body in the theme's own colour,
      // such as White's #ffffff, which the stylesheet does not know.
      expect(UNPAINTED).toContain(getComputedStyle(root).backgroundColor);
      expect(UNPAINTED).not.toContain(
        getComputedStyle(document.body).backgroundColor
      );
    }
  );

  it('still fills the frame in Hub and GO', () => {
    document.documentElement.classList.add('torq-framed');
    expect(getComputedStyle(root).height).toBe('100%');
  });
});
