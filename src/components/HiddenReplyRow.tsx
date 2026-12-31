import { Box, Button, Typography } from '@mui/material';
import VisibilityOffOutlinedIcon from '@mui/icons-material/VisibilityOffOutlined';

export const HIDDEN_REPLY_ATTR = 'data-torq-hidden-reply';

/**
 * Stands in for a reply from someone the viewer hid, so the thread and its
 * count still add up. Show reveals that one reply.
 */
export function HiddenReplyRow({
  onShow,
  compact = false,
}: {
  onShow: () => void;
  compact?: boolean;
}) {
  return (
    <Box
      {...{ [HIDDEN_REPLY_ATTR]: '' }}
      data-testid="hidden-reply"
      onClick={(event) => event.stopPropagation()}
      sx={{
        alignItems: 'center',
        border: '1px solid',
        borderColor: 'divider',
        borderRadius: compact ? 1.5 : 2,
        color: 'text.secondary',
        display: 'flex',
        gap: 1,
        minHeight: compact ? 0 : 52,
        my: compact ? 0 : '6px',
        pl: compact ? 1 : 2,
        pr: compact ? 0.5 : 1,
        py: compact ? 0.25 : 0.5,
      }}
    >
      <VisibilityOffOutlinedIcon sx={{ fontSize: compact ? 16 : 18 }} />
      <Typography
        variant="body2"
        color="text.secondary"
        sx={{ flex: 1, minWidth: 0 }}
      >
        Reply from someone you hid
      </Typography>
      <Button
        size="small"
        onClick={(event) => {
          event.stopPropagation();
          onShow();
        }}
      >
        Show
      </Button>
    </Box>
  );
}
