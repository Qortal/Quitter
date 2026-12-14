import {
  alpha,
  darken,
  decomposeColor,
  getContrastRatio,
  lighten,
  recomposeColor,
  type Theme,
} from '@mui/material/styles';

/** How strongly a comment box with a tip that checks out is tinted. */
export const TIP_TINT_ALPHA = 0.12;
/** The tonal chip's fill, over a plain or a tinted comment. */
export const TIP_CHIP_ALPHA = { light: 0.16, dark: 0.2 };

/** QORT with up to 8 decimals, as tips are paid (not rounded to 2). */
export const formatTipQort = (amount: number) =>
  amount.toLocaleString('en-US', { maximumFractionDigits: 8 });

/** `over` laid on `under` (an opaque colour), as the screen shows it. */
function blend(over: string, under: string): string {
  const top = decomposeColor(over);
  const bottom = decomposeColor(under);
  const a =
    top.type === 'rgba' || top.type === 'hsla' ? (top.values[3] ?? 1) : 1;
  const mix = (i: number) =>
    Math.round(Number(top.values[i]) * a + Number(bottom.values[i]) * (1 - a));
  return recomposeColor({ type: 'rgb', values: [mix(0), mix(1), mix(2)] });
}

/**
 * The tonal chip's text: the primary colour darkened (light themes) or
 * lightened (dark themes) until it reads at 4.5:1 on the chip, both on a
 * plain comment and on a tinted one, over the paper and the page.
 */
export function tipTextColor(theme: Theme): string {
  const mode = theme.palette.mode;
  const primary = theme.palette.primary.main;
  const chip = alpha(primary, TIP_CHIP_ALPHA[mode]);
  const tint = alpha(primary, TIP_TINT_ALPHA);
  const grounds = [
    theme.palette.background.paper,
    theme.palette.background.default,
  ].flatMap((ground) => {
    const solid = blend(ground, mode === 'dark' ? '#000' : '#fff');
    return [blend(chip, solid), blend(chip, blend(tint, solid))];
  });
  const shift = mode === 'dark' ? lighten : darken;
  for (let step = 0; step <= 20; step += 1) {
    const candidate = shift(primary, step * 0.05);
    if (grounds.every((ground) => getContrastRatio(candidate, ground) >= 4.5)) {
      return candidate;
    }
  }
  return theme.palette.text.primary;
}
