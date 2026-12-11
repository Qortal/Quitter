import { useEffect, useState } from 'react';
import { Typography } from '@mui/material';
import type { Notification } from '../../state/global/notifications';
import { isTqc1Reply, tqc1CommentAbout } from '../../utils/tqc1Replies';

/**
 * Under an answer or mention in a comment on a Q-Tube video, playlist or
 * series: what it is on. Nothing for one on a Torq post.
 */
export function CommentAboutLine({
  notification,
}: {
  notification: Notification;
}) {
  const { postId, postName } = notification;
  const comment = Boolean(postId && postName && isTqc1Reply(postId));
  const [about, setAbout] = useState<string | null>(null);

  useEffect(() => {
    if (!comment || !postId || !postName) return;
    let alive = true;
    tqc1CommentAbout({ name: postName, identifier: postId }).then(
      (text) => {
        if (alive) setAbout(text);
      },
      () => undefined
    );
    return () => {
      alive = false;
    };
  }, [comment, postId, postName]);

  if (!about) return null;
  return (
    <Typography
      data-testid="comment-about"
      sx={{
        color: 'text.secondary',
        fontSize: 13,
        lineHeight: 1.4,
        mt: 0.25,
        overflow: 'hidden',
        textOverflow: 'ellipsis',
        whiteSpace: 'nowrap',
      }}
    >
      {about}
    </Typography>
  );
}
