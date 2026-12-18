import { useSetAtom } from 'jotai';
import { styled } from '@mui/system';
import { Button, Typography } from '@mui/material';
import ChatBubbleOutlineRoundedIcon from '@mui/icons-material/ChatBubbleOutlineRounded';
import { useGlobal } from 'qapp-core';
import { useRevReplies } from '../../hooks/useRevReplies';
import { revViewerAtom } from '../../state/global/revs';
import type { RevPostItem } from '../../utils/revPost';
import { preloadRevViewer } from './revChunks';
import { revPostRows } from './RevPostBlock';

const Box = styled('section')(({ theme }) => ({
  display: 'flex',
  flexWrap: 'wrap',
  alignItems: 'center',
  gap: theme.spacing(1.5),
  padding: theme.spacing(2),
  borderBottom: `1px solid ${theme.palette.divider}`,
  '@media (max-width: 1000px)': { padding: '12px 8px' },
}));

const Words = styled('div')({ flex: '1 1 200px', minWidth: 0 });

/**
 * Under a post that is one Rev (utils/revPost loneRevOf), in place of the
 * post's own replies: the Rev's replies, which open in the player, where
 * they are read and written, as everywhere else the Rev is.
 */
export function RevPostReplies({ rev }: { rev: RevPostItem }) {
  const { auth } = useGlobal();
  const playRevs = useSetAtom(revViewerAtom);
  const { count } = useRevReplies(
    { name: rev.name, identifier: rev.identifier },
    false
  );

  const open = (focus: boolean) =>
    playRevs({
      people: [{ name: rev.name, revs: revPostRows([rev]) }],
      startName: rev.name,
      startIdentifier: rev.identifier,
      openSheet: { tab: 'replies', focus },
    });

  return (
    <Box data-testid="rev-post-replies" onPointerEnter={preloadRevViewer}>
      <Words>
        <Typography variant="h6" fontWeight={700} component="h2">
          Replies
        </Typography>
        <Typography variant="body2" color="text.secondary">
          {count == null
            ? 'This post is a Rev: its replies are the Rev’s.'
            : count === 0
              ? 'No replies to this Rev yet.'
              : `${count} ${count === 1 ? 'reply' : 'replies'} to this Rev.`}
        </Typography>
      </Words>
      {count ? (
        <Button variant="outlined" onClick={() => open(false)}>
          Read replies
        </Button>
      ) : null}
      {auth?.name ? (
        <Button
          variant="contained"
          startIcon={<ChatBubbleOutlineRoundedIcon />}
          onClick={() => open(true)}
        >
          Reply
        </Button>
      ) : null}
    </Box>
  );
}
