import { useEffect, useState } from 'react';
import { Box } from '@mui/material';
import { alpha } from '@mui/material/styles';
import type { Notification } from '../../state/global/notifications';
import { plainMentionText } from '../../utils/plainMentions';
import { loadSuperLikeMessage } from '../../utils/superLikes';
import { SUPER_GOLD } from './superLikeStyle';

/** The message a SuperLike came with, under its notification. */
export function SuperLikeNotificationQuote({
  notification,
}: {
  notification: Notification;
}) {
  const [message, setMessage] = useState('');
  const { userName, superLikeIdentifier } = notification;

  useEffect(() => {
    if (!userName || !superLikeIdentifier) return;
    let alive = true;
    loadSuperLikeMessage(userName, superLikeIdentifier).then(
      (text) => {
        if (alive) setMessage(text);
      },
      () => undefined
    );
    return () => {
      alive = false;
    };
  }, [userName, superLikeIdentifier]);

  if (!message) return null;
  return (
    <Box
      data-testid="superlike-notification-message"
      sx={{
        alignSelf: 'flex-start',
        maxWidth: '100%',
        mt: 0.25,
        px: 1.25,
        py: 0.75,
        borderRadius: '4px 14px 14px 14px',
        bgcolor: (theme) =>
          alpha(SUPER_GOLD, theme.palette.mode === 'dark' ? 0.12 : 0.1),
        borderLeft: `2px solid ${alpha(SUPER_GOLD, 0.8)}`,
        color: 'text.primary',
        fontSize: 14,
        lineHeight: 1.45,
        whiteSpace: 'pre-wrap',
        wordBreak: 'break-word',
        display: '-webkit-box',
        WebkitLineClamp: 4,
        WebkitBoxOrient: 'vertical',
        overflow: 'hidden',
      }}
    >
      {plainMentionText(message)}
    </Box>
  );
}
