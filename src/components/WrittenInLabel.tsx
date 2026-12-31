import type { MouseEvent, SyntheticEvent } from 'react';
import { Box } from '@mui/material';
import { alpha } from '@mui/material/styles';
import OpenInNewRoundedIcon from '@mui/icons-material/OpenInNewRounded';

const ACCENTS: Record<string, string> = {
  'q-tube': '#e23d3d',
};

const stop = (event: SyntheticEvent) => event.stopPropagation();

/**
 * Which app a reply was written in, beside its time: "Q-Tube". With a link
 * it is a button that opens the reply where it was written, in that app.
 */
export function WrittenInLabel({
  app,
  link,
  onOpen,
}: {
  app: string;
  /** A `qortal://APP/` link to where it was written. */
  link?: string | null;
  onOpen?: (event: MouseEvent, link: string) => void;
}) {
  const accent = ACCENTS[app.toLowerCase()];
  const opens = Boolean(link && onOpen);
  return (
    <Box
      component={opens ? 'button' : 'span'}
      data-testid="written-in-label"
      {...(opens
        ? {
            type: 'button',
            'data-post-control': '',
            'data-post-link': '',
            'data-url': link,
            title: `Open in ${app}`,
            'aria-label': `Written in ${app}. Open it in ${app}`,
            onClick: (event: MouseEvent) => {
              event.stopPropagation();
              event.preventDefault();
              onOpen!(event, link!);
            },
            onPointerDown: stop,
            onMouseDown: stop,
            onTouchStart: stop,
            onContextMenu: stop,
          }
        : {
            title: `Written in ${app}`,
            'aria-label': `Written in ${app}`,
          })}
      sx={{
        alignItems: 'center',
        background: 'none',
        border: '1px solid',
        borderColor: accent ? alpha(accent, 0.5) : 'divider',
        borderRadius: 999,
        color: accent || 'text.secondary',
        display: 'inline-flex',
        flexShrink: 0,
        font: 'inherit',
        fontSize: 11.5,
        fontWeight: 700,
        gap: 0.4,
        lineHeight: 1,
        m: 0,
        px: 0.75,
        py: 0.4,
        whiteSpace: 'nowrap',
        ...(opens
          ? {
              cursor: 'pointer',
              transition: 'background-color 120ms, border-color 120ms',
              '&:hover': {
                backgroundColor: (theme) =>
                  alpha(accent || theme.palette.text.primary, 0.08),
                borderColor: (theme) =>
                  accent ? alpha(accent, 0.8) : theme.palette.text.secondary,
              },
              '&:focus-visible': {
                outline: '2px solid',
                outlineColor: 'primary.main',
                outlineOffset: 1,
              },
            }
          : {}),
      }}
    >
      {app}
      {opens ? (
        <OpenInNewRoundedIcon aria-hidden sx={{ fontSize: 11, opacity: 0.8 }} />
      ) : null}
    </Box>
  );
}
