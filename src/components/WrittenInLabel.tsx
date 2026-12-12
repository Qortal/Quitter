import { Box } from '@mui/material';
import { alpha } from '@mui/material/styles';

const ACCENTS: Record<string, string> = {
  'q-tube': '#e23d3d',
};

/** Which app a reply was written in, beside its time: "Q-Tube". */
export function WrittenInLabel({ app }: { app: string }) {
  const accent = ACCENTS[app.toLowerCase()];
  return (
    <Box
      component="span"
      data-testid="written-in-label"
      title={`Written in ${app}`}
      aria-label={`Written in ${app}`}
      sx={{
        border: '1px solid',
        borderColor: accent ? alpha(accent, 0.5) : 'divider',
        borderRadius: 999,
        color: accent || 'text.secondary',
        display: 'inline-flex',
        flexShrink: 0,
        fontSize: 11.5,
        fontWeight: 700,
        lineHeight: 1,
        px: 0.75,
        py: 0.4,
        whiteSpace: 'nowrap',
      }}
    >
      {app}
    </Box>
  );
}
