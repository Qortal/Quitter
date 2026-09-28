export type VideoOrientation = 'vertical' | 'horizontal';

export type VideoFrameSize = 'post' | 'quote' | 'embed';

/** Desktop avatar (40px) plus the gap before the post text (12px). */
export const POST_AVATAR_GUTTER = '52px';

export function videoOrientation(width: number, height: number): VideoOrientation {
  return width > 0 && height > width ? 'vertical' : 'horizontal';
}

/**
 * Portrait clips stay a phone-shaped column. Landscape clips use the post width.
 * A known pixel ratio keeps 4:5 and 4:3 from being forced into 9:16 or 16:9.
 */
export function videoFrameLayout(
  orientation: VideoOrientation,
  size: VideoFrameSize,
  ratio?: { width: number; height: number } | null
) {
  const aspectRatio =
    ratio && ratio.width > 0 && ratio.height > 0
      ? `${ratio.width} / ${ratio.height}`
      : orientation === 'vertical'
        ? '9 / 16'
        : '16 / 9';
  const portrait = orientation === 'vertical';
  const fraction =
    ratio && ratio.height > 0 ? ratio.width / ratio.height : 9 / 16;

  if (size === 'embed') {
    return {
      root: { width: '100%' },
      shell: { width: '100%' },
      frame: { aspectRatio: '16 / 9' },
    };
  }

  if (size === 'quote') {
    return portrait
      ? {
          root: { width: '100%' },
          shell: { width: 'min(100%, 160px)', marginInline: 'auto' },
          frame: { aspectRatio },
        }
      : {
          root: { width: '100%' },
          shell: { width: '100%' },
          frame: { aspectRatio, maxHeight: '168px' },
        };
  }

  // The text column starts after the avatar. Stretch the centering box back
  // across that gutter so a portrait clip sits in the middle of the card.
  return portrait
    ? {
        root: {
          width: 'calc(100% + var(--torq-avatar-gutter, 0px))',
          marginLeft: 'calc(var(--torq-avatar-gutter, 0px) * -1)',
          display: 'flex',
          justifyContent: 'center',
        },
        shell: {
          width: `min(100%, calc(min(520px, 62vh) * ${fraction}))`,
          maxWidth: '100%',
        },
        frame: { aspectRatio },
      }
    : {
        root: { width: '100%' },
        shell: { width: '100%' },
        frame: { aspectRatio, maxHeight: '480px' },
      };
}
