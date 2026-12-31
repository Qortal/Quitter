/**
 * How a Rev's text looks. The editor's style chips and every screen that
 * plays a Rev use these, so a caption looks the same everywhere.
 */
import type { CSSProperties } from 'react';
import type { RevTextLayer, RevTextStyle } from './revLayers';

const SANS = "Inter, 'Segoe UI', ui-sans-serif, system-ui, sans-serif";

export const REV_TEXT_FONTS: Record<RevTextStyle, CSSProperties> = {
  classic: { fontFamily: SANS, fontWeight: 600 },
  strong: {
    fontFamily: SANS,
    fontWeight: 800,
    textTransform: 'uppercase',
    letterSpacing: '-0.01em',
  },
  serif: {
    fontFamily: "Georgia, 'Noto Serif', 'Times New Roman', serif",
    fontWeight: 600,
    fontStyle: 'italic',
  },
  mono: {
    fontFamily:
      "ui-monospace, 'SFMono-Regular', 'Roboto Mono', 'Noto Sans Mono', Menlo, Consolas, monospace",
    fontWeight: 500,
  },
  neon: { fontFamily: SANS, fontWeight: 700 },
};

export const REV_TEXT_STYLE_LABELS: Record<RevTextStyle, string> = {
  classic: 'Classic',
  strong: 'Strong',
  serif: 'Serif',
  mono: 'Mono',
  neon: 'Neon',
};

/** Swatches in the text tool. White first: it reads on almost any photo. */
export const REV_TEXT_COLORS = [
  '#ffffff',
  '#111111',
  '#5eb049',
  '#84aff0',
  '#1d9bf0',
  '#7856ff',
  '#f91880',
  '#ff5a36',
  '#ffb800',
  '#fff36b',
] as const;

function channel(hex: string, offset: number): number {
  const value = parseInt(hex.slice(offset, offset + 2), 16) / 255;
  return value <= 0.03928 ? value / 12.92 : ((value + 0.055) / 1.055) ** 2.4;
}

export function relativeLuminance(hex: string): number {
  if (!/^#[0-9a-f]{6}$/i.test(hex)) return 1;
  return (
    0.2126 * channel(hex, 1) +
    0.7152 * channel(hex, 3) +
    0.0722 * channel(hex, 5)
  );
}

/** Black or white, whichever reads better on this colour. */
export function readableOn(hex: string): '#111111' | '#ffffff' {
  return relativeLuminance(hex) > 0.45 ? '#111111' : '#ffffff';
}

function mixWithWhite(hex: string, amount: number): string {
  if (!/^#[0-9a-f]{6}$/i.test(hex)) return '#ffffff';
  const mix = (offset: number) =>
    Math.round(
      parseInt(hex.slice(offset, offset + 2), 16) * (1 - amount) + 255 * amount
    )
      .toString(16)
      .padStart(2, '0');
  return `#${mix(1)}${mix(3)}${mix(5)}`;
}

/** `#rrggbb` as `rgba(…)` at this opacity. */
export function withAlpha(hex: string, alpha: number): string {
  if (!/^#[0-9a-f]{6}$/i.test(hex)) return `rgba(0, 0, 0, ${alpha})`;
  const value = (offset: number) => parseInt(hex.slice(offset, offset + 2), 16);
  return `rgba(${value(1)}, ${value(3)}, ${value(5)}, ${alpha})`;
}

/** WCAG contrast between two colours: 1 (none) to 21 (black on white). */
export function contrastRatio(first: string, second: string): number {
  const [light, dark] = [
    relativeLuminance(first),
    relativeLuminance(second),
  ].sort((a, b) => b - a);
  return (light + 0.05) / (dark + 0.05);
}

/** Red, green, and blue (0–255) as `#rrggbb`. */
export function toHexColor(red: number, green: number, blue: number): string {
  const part = (value: number) =>
    Math.max(0, Math.min(255, Math.round(value)))
      .toString(16)
      .padStart(2, '0');
  return `#${part(red)}${part(green)}${part(blue)}`;
}

/** The average colour of RGBA pixels, ignoring see-through ones. */
export function averageColor(pixels: ArrayLike<number>): string | null {
  let red = 0;
  let green = 0;
  let blue = 0;
  let weight = 0;
  for (let index = 0; index + 3 < pixels.length; index += 4) {
    const alpha = pixels[index + 3] / 255;
    red += pixels[index] * alpha;
    green += pixels[index + 1] * alpha;
    blue += pixels[index + 2] * alpha;
    weight += alpha;
  }
  return weight > 0
    ? toHexColor(red / weight, green / weight, blue / weight)
    : null;
}

/** Colours and highlight for one text layer. */
export function revTextPaint(
  layer: Pick<
    RevTextLayer,
    'style' | 'color' | 'background' | 'backgroundColor'
  >
): CSSProperties {
  const { color, backgroundColor: fill } = layer;
  if (layer.style === 'neon') {
    return {
      color: mixWithWhite(color, 0.7),
      textShadow: `0 0 0.06em #ffffff, 0 0 0.2em ${color}, 0 0 0.5em ${color}, 0 0 1em ${color}`,
      ...(layer.background !== 'none' && {
        backgroundColor: withAlpha(
          fill ?? '#000000',
          layer.background === 'solid' && fill ? 0.85 : 0.55
        ),
      }),
    };
  }
  if (layer.background === 'solid') {
    return fill
      ? { color, backgroundColor: fill }
      : { color: readableOn(color), backgroundColor: color };
  }
  if (layer.background === 'soft') {
    return { color, backgroundColor: withAlpha(fill ?? '#000000', 0.55) };
  }
  return { color, textShadow: '0 0.04em 0.3em rgba(0, 0, 0, 0.35)' };
}

export type RevTextSegment =
  | { kind: 'text'; value: string }
  | { kind: 'mention'; value: string; name: string }
  | { kind: 'tag'; value: string; tag: string };

// The same mention and hashtag forms posts recognise.
const SEGMENT_PATTERN = /(^|\s)(@\{[^}]+\}|@[a-zA-Z0-9_-]+|#\w+)/g;

/** Caption text split into plain runs, @mentions, and #tags. */
export function splitRevText(text: string): RevTextSegment[] {
  const segments: RevTextSegment[] = [];
  let last = 0;
  for (const match of text.matchAll(SEGMENT_PATTERN)) {
    const start = (match.index ?? 0) + match[1].length;
    const token = match[2];
    if (start > last)
      segments.push({ kind: 'text', value: text.slice(last, start) });
    if (token.startsWith('#')) {
      segments.push({ kind: 'tag', value: token, tag: token.slice(1) });
    } else {
      const name = token.startsWith('@{')
        ? token.slice(2, -1).trim()
        : token.slice(1);
      segments.push({ kind: 'mention', value: token, name });
    }
    last = start + token.length;
  }
  if (last < text.length)
    segments.push({ kind: 'text', value: text.slice(last) });
  return segments;
}

/** `@name`, or `@{name}` when the name has spaces or symbols. */
export function mentionToken(name: string): string {
  return /^[a-zA-Z0-9_-]+$/.test(name) ? `@${name}` : `@{${name}}`;
}

type TextColors = Pick<
  RevTextLayer,
  'color' | 'background' | 'backgroundColor'
>;

/**
 * A caption's colours with the highlight in its own colour, the way the text
 * tool edits them. Older captions looked the same without one: a solid
 * highlight took the text colour, with black or white words, and a soft one
 * was see-through black.
 */
export function explicitTextColors<T extends TextColors>(draft: T): T {
  if (draft.backgroundColor || draft.background === 'none') return draft;
  return draft.background === 'solid'
    ? {
        ...draft,
        backgroundColor: draft.color,
        color: readableOn(draft.color),
      }
    : { ...draft, backgroundColor: '#000000' };
}

/**
 * Gives a caption a highlight in this colour, turning one on if needed, and
 * keeps the words readable on it.
 */
export function withTextBackground<T extends TextColors>(
  draft: T,
  color: string
): T {
  const background = draft.background === 'none' ? 'solid' : draft.background;
  const next = { ...draft, background, backgroundColor: color };
  if (background === 'solid' && contrastRatio(draft.color, color) < 2.2) {
    next.color = readableOn(color);
  }
  return next;
}
