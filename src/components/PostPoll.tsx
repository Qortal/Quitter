import { alpha, Box, Typography, useTheme } from '@mui/material';
import CheckRoundedIcon from '@mui/icons-material/CheckRounded';
import { usePollVotes } from '../hooks/usePollVotes';
import { PollVoters } from './PollVoters';
import type { PostPoll as PostPollData } from '../utils/polls';

export function PostPoll({
  postId,
  poll,
  isAuthor = false,
  shouldFetch = true,
  onUserClick,
}: {
  postId: string;
  poll: PostPollData;
  isAuthor?: boolean;
  shouldFetch?: boolean;
  onUserClick?: (userName: string) => void;
}) {
  const theme = useTheme();
  const { counts, total, myOptionId, isVoting, vote, votes = [], votersByOption } =
    usePollVotes(postId, shouldFetch);
  const showResults = Boolean(myOptionId || isAuthor);

  return (
    <Box
      onClick={(event) => event.stopPropagation()}
      sx={{
        border: '1px solid',
        borderColor: 'divider',
        borderRadius: '16px',
        display: 'grid',
        gap: 1,
        minWidth: 0,
        mt: 1.5,
        p: { xs: 1, sm: 1.25 },
        width: '100%',
      }}
    >
      {poll.options.map((option) => {
        const count = counts[option.id] || 0;
        const percent = total > 0 ? Math.round((count / total) * 100) : 0;
        const selected = myOptionId === option.id;
        const voters =
          votersByOption?.[option.id] ||
          votes.filter((vote) => vote.optionId === option.id);
        return (
          <Box
            key={option.id}
            sx={{
              bgcolor: 'transparent',
              border: '1px solid',
              borderColor: selected ? 'primary.main' : 'divider',
              borderRadius: '12px',
              overflow: 'visible',
              position: 'relative',
              transition: 'border-color 180ms ease, transform 180ms ease',
              zIndex: 1,
              '&:hover, &:focus-within': {
                borderColor: 'primary.main',
                transform: showResults ? 'none' : 'translateY(-1px)',
                zIndex: 5,
              },
            }}
          >
            <Box
              aria-label={
                showResults
                  ? `${option.text}, ${percent} percent`
                  : `Vote for ${option.text}`
              }
              component="button"
              disabled={isVoting}
              onClick={() => void vote(option.id)}
              type="button"
              sx={{
                bgcolor: 'transparent',
                border: 0,
                cursor: isVoting ? 'wait' : 'pointer',
                inset: 0,
                p: 0,
                position: 'absolute',
                zIndex: 0,
              }}
            />
            {showResults && (
              <Box
                sx={{
                  borderRadius: 'inherit',
                  inset: 0,
                  overflow: 'hidden',
                  pointerEvents: 'none',
                  position: 'absolute',
                }}
              >
                <Box
                  sx={{
                    bgcolor: selected
                      ? alpha(theme.palette.primary.main, 0.22)
                      : 'action.hover',
                    height: '100%',
                    left: 0,
                    position: 'absolute',
                    top: 0,
                    transition: 'width 400ms ease',
                    width: `${percent}%`,
                  }}
                />
              </Box>
            )}
            <Box
              sx={{
                alignItems: 'center',
                display: 'flex',
                gap: 1,
                justifyContent: 'space-between',
                minHeight: 44,
                pointerEvents: 'none',
                px: { xs: 1.25, sm: 1.5 },
                py: 1,
                position: 'relative',
                zIndex: 1,
              }}
            >
              <Box sx={{ alignItems: 'flex-start', display: 'flex', gap: 0.75, minWidth: 0 }}>
                {selected && (
                  <CheckRoundedIcon
                    sx={{ color: 'primary.main', flexShrink: 0, fontSize: 18, mt: '2px' }}
                  />
                )}
                <Typography
                  sx={{
                    fontSize: 14,
                    fontWeight: selected ? 750 : 600,
                    overflowWrap: 'anywhere',
                    wordBreak: 'break-word',
                  }}
                >
                  {option.text}
                </Typography>
              </Box>
              {showResults && (
                <Box
                  sx={{
                    alignItems: 'center',
                    display: 'flex',
                    flexShrink: 0,
                    gap: 0.75,
                  }}
                >
                  <Box sx={{ pointerEvents: 'auto' }}>
                    <PollVoters
                      optionText={option.text}
                      voters={voters}
                      onUserClick={onUserClick}
                    />
                  </Box>
                  <Typography
                    sx={{
                      color: 'text.secondary',
                      flexShrink: 0,
                      fontSize: 13,
                      fontWeight: 700,
                    }}
                  >
                    {percent}%
                  </Typography>
                </Box>
              )}
            </Box>
          </Box>
        );
      })}
      <Typography
        sx={{
          color: 'text.secondary',
          fontSize: 12,
          lineHeight: 1.4,
          px: 0.5,
        }}
      >
        {total === 0
          ? 'No votes yet'
          : `${total} ${total === 1 ? 'vote' : 'votes'}`}
        {myOptionId ? ' · Tap another choice to change your vote' : ''}
      </Typography>
    </Box>
  );
}
