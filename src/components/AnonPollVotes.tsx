import { useState } from 'react';
import { Box, Popover, Typography } from '@mui/material';
import VisibilityOffOutlinedIcon from '@mui/icons-material/VisibilityOffOutlined';

const MAX_VISIBLE_MARKS = 3;

function AnonMark({ overlap = false }: { overlap?: boolean }) {
  return (
    <Box
      aria-hidden
      sx={{
        alignItems: 'center',
        bgcolor: 'action.selected',
        border: '2px solid',
        borderColor: 'background.paper',
        borderRadius: '999px',
        color: 'text.secondary',
        display: 'flex',
        height: 22,
        justifyContent: 'center',
        ml: overlap ? '-6px' : 0,
        width: 22,
      }}
    >
      <VisibilityOffOutlinedIcon sx={{ fontSize: 13 }} />
    </Box>
  );
}

export function AnonPollVotes({
  count,
  optionText,
}: {
  count: number;
  optionText: string;
}) {
  const [anchor, setAnchor] = useState<HTMLElement | null>(null);
  const title =
    count === 1
      ? `1 anonymous vote for ${optionText}`
      : `${count} anonymous votes for ${optionText}`;
  const visibleMarks = Math.min(count, MAX_VISIBLE_MARKS);
  const extra = count - visibleMarks;

  return (
    <>
      <Box
        aria-label={title}
        component="button"
        data-testid="anon-poll-votes"
        disabled={count <= 0}
        onClick={(event) => {
          event.stopPropagation();
          event.preventDefault();
          if (count > 0) setAnchor(event.currentTarget);
        }}
        type="button"
        sx={{
          alignItems: 'center',
          bgcolor: 'transparent',
          border: 0,
          color: 'text.secondary',
          cursor: count > 0 ? 'pointer' : 'default',
          display: 'inline-flex',
          font: 'inherit',
          fontSize: 13,
          fontWeight: 700,
          gap: 0.5,
          p: 0,
        }}
      >
        {visibleMarks > 0 && (
          <Box sx={{ display: 'inline-flex' }}>
            {Array.from({ length: visibleMarks }, (_, index) => (
              <AnonMark key={index} overlap={index > 0} />
            ))}
            {extra > 0 && (
              <Box
                sx={{
                  alignItems: 'center',
                  bgcolor: 'action.selected',
                  border: '2px solid',
                  borderColor: 'background.paper',
                  borderRadius: '999px',
                  display: 'flex',
                  fontSize: 10,
                  fontWeight: 800,
                  height: 22,
                  justifyContent: 'center',
                  ml: '-6px',
                  minWidth: 22,
                  px: 0.5,
                }}
              >
                +{extra}
              </Box>
            )}
          </Box>
        )}
        {count}
      </Box>
      <Popover
        anchorEl={anchor}
        anchorOrigin={{ horizontal: 'right', vertical: 'top' }}
        onClick={(event) => event.stopPropagation()}
        onClose={() => setAnchor(null)}
        open={Boolean(anchor)}
        transformOrigin={{ horizontal: 'right', vertical: 'bottom' }}
      >
        <Box sx={{ maxHeight: 280, overflowY: 'auto', py: 0.5, width: 220 }}>
          <Typography sx={{ fontSize: 13, fontWeight: 700, px: 2, py: 1 }}>
            {title}
          </Typography>
          {Array.from({ length: count }, (_, index) => (
            <Typography
              key={index}
              sx={{ color: 'text.secondary', fontSize: 13, px: 2, py: 0.75 }}
            >
              Anonymous
            </Typography>
          ))}
        </Box>
      </Popover>
    </>
  );
}
