import { createContext, useContext, useMemo, type ReactNode } from 'react';
import { alpha, Box, Tooltip } from '@mui/material';
import { useAtomValue } from 'jotai';
import { selectAtom } from 'jotai/utils';
import { publishedPollChoicesAtom } from '../state/global/polls';
import { pollChoiceFor } from '../utils/pollChoice';

/** Poll post ids around a reply, nearest first. */
const PollChoicePostContext = createContext<readonly string[]>([]);

/**
 * Replies under this post can read the poll choice each author published.
 * Nested replies keep the posts above, so a vote in the top poll still shows.
 */
export function PollChoicePost({
  postId,
  children,
}: {
  postId: string;
  children: ReactNode;
}) {
  const outer = useContext(PollChoicePostContext);
  const postIds = useMemo(
    () => [postId, ...outer.filter((id) => id !== postId)],
    [outer, postId]
  );
  return (
    <PollChoicePostContext.Provider value={postIds}>
      {children}
    </PollChoicePostContext.Provider>
  );
}

/**
 * The choice this reply's author voted for, if any. Each reply re-renders
 * only when its own label changes, not whenever some poll's votes load.
 */
export function usePollChoiceLabel(userName?: string | null): string | null {
  const postIds = useContext(PollChoicePostContext);
  const labelAtom = useMemo(
    () =>
      selectAtom(publishedPollChoicesAtom, (maps) => {
        for (const postId of postIds) {
          const choice = pollChoiceFor(maps[postId], userName);
          if (choice) return choice;
        }
        return null;
      }),
    [postIds, userName]
  );
  return useAtomValue(labelAtom);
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
