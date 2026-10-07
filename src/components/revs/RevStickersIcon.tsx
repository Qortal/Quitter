import { SvgIcon, type SvgIconProps } from '@mui/material';

/**
 * A sticker peeling at one corner: the button for mentions, links, polls,
 * GIFs, and emoji, which a smiley alone undersold.
 */
export function RevStickersIcon(props: SvgIconProps) {
  return (
    <SvgIcon {...props}>
      <path d="M6 3h12a3 3 0 0 1 3 3v8.6L14.6 21H6a3 3 0 0 1-3-3V6a3 3 0 0 1 3-3Zm0 2a1 1 0 0 0-1 1v12a1 1 0 0 0 1 1h7.6v-2.4a3.6 3.6 0 0 1 3.6-3.6H19V6a1 1 0 0 0-1-1H6Z" />
      <path
        d="M15.6 19.2 19.2 15.6h-2a1.6 1.6 0 0 0-1.6 1.6v2Z"
        opacity={0.55}
      />
      <circle cx="9.2" cy="9.6" r="1.25" />
      <circle cx="14.8" cy="9.6" r="1.25" />
      <path d="M8.4 12.6a.9.9 0 0 1 1.2.4 2.7 2.7 0 0 0 4.4.4.9.9 0 1 1 1.5 1 4.5 4.5 0 0 1-7.5-.6.9.9 0 0 1 .4-1.2Z" />
    </SvgIcon>
  );
}
