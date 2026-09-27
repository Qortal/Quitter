import { createContext, useContext, type ReactNode } from 'react';
import { alpha, Box, Tooltip } from '@mui/material';
import { useAtomValue } from 'jotai';
import { publishedPollChoicesAtom } from '../state/global/polls';
import { pollChoiceFor } from '../utils/pollChoice';

const PollChoicePostContext = createContext<string | null>(null);

/** Replies under this post can read the poll choice each author published. */
export function PollChoicePost({
  postId,
  children,
}: {
  postId: string;
  children: ReactNode;
}) {
  return (
    <PollChoicePostContext.Provider value={postId}>
      {children}
    </PollChoicePostContext.Provider>
  );
}

export function usePollChoiceLabel(userName?: string | null): string | null {
  const postId = useContext(PollChoicePostContext);
  const maps = useAtomValue(publishedPollChoicesAtom);
  if (!postId) return null;
  return pollChoiceFor(maps[postId], userName);
}

export function PollChoiceMark({ text }: { text: string }) {
  return (
    <Tooltip title={`Voted ${text}`}>
      <Box
        component="span"
        aria-label={`Voted ${text}`}
        data-testid="poll-choice"
        onClick={(event) => event.stopPropagation()}
        sx={{
          alignSelf: 'center',
          bgcolor: (theme) => alpha(theme.palette.primary.main, 0.12),
          borderRadius: 999,
          color: 'primary.main',
          flex: '0 1 auto',
          fontSize: 11,
          fontWeight: 650,
          lineHeight: 1.4,
          maxWidth: 148,
          minWidth: 0,
          overflow: 'hidden',
          px: 0.75,
          py: '1px',
          textOverflow: 'ellipsis',
          whiteSpace: 'nowrap',
        }}
      >
        {text}
      </Box>
    </Tooltip>
  );
}
