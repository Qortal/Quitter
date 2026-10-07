import { useState } from 'react';
import { styled } from '@mui/system';
import { useNavigate } from 'react-router-dom';
import { CircularProgress, Typography } from '@mui/material';
import LeaderboardIcon from '@mui/icons-material/Leaderboard';
import { QortalAvatar } from '../QortalAvatar';
import { pressable } from '../../styles/pressable';
import { useCreatorRanks } from '../../hooks/useCreatorRanks';
import {
  CREATOR_SORTS,
  creatorStatLabel,
  sortCreators,
  type CreatorSort,
} from '../../utils/creatorRanks';

const Results = styled('div')(({ theme }) => ({
  display: 'flex',
  flexDirection: 'column',
  gap: theme.spacing(1.25),
}));

const SortRow = styled('div')(({ theme }) => ({
  display: 'flex',
  flexWrap: 'wrap',
  gap: theme.spacing(1),
  marginBottom: theme.spacing(1.5),
}));

const SortButton = styled('button')<{ $active?: boolean }>(({ theme, $active }) => ({
  appearance: 'none',
  borderRadius: 999,
  border: `1px solid ${
    $active ? theme.palette.primary.main : theme.palette.divider
  }`,
  background: $active ? theme.palette.primary.main : 'transparent',
  color: $active ? '#fff' : theme.palette.text.primary,
  padding: theme.spacing(0.75, 1.25),
  fontWeight: 650,
  fontSize: 13,
  cursor: 'pointer',
  '@media (pointer: coarse)': {
    minHeight: 44,
    padding: theme.spacing(1, 1.5),
  },
}));

const CreatorRow = styled('button')(({ theme }) => ({
  appearance: 'none',
  width: '100%',
  textAlign: 'left',
  color: 'inherit',
  display: 'flex',
  alignItems: 'center',
  gap: theme.spacing(1.5),
  padding: theme.spacing(1.5),
  borderRadius: 12,
  cursor: 'pointer',
  border: `1px solid ${theme.palette.divider}`,
  backgroundColor:
    theme.palette.mode === 'dark'
      ? 'rgba(255, 255, 255, 0.05)'
      : 'rgba(0, 0, 0, 0.02)',
  ...pressable(theme, {
    hover: {
      borderColor: theme.palette.primary.main,
      backgroundColor:
        theme.palette.mode === 'dark'
          ? 'rgba(29, 155, 240, 0.1)'
          : 'rgba(29, 155, 240, 0.05)',
    },
  }),
}));

const Rank = styled('span')(({ theme }) => ({
  width: 28,
  flexShrink: 0,
  fontWeight: 800,
  color: theme.palette.text.secondary,
}));

const EmptyState = styled('div')(({ theme }) => ({
  display: 'flex',
  flexDirection: 'column',
  alignItems: 'center',
  justifyContent: 'center',
  padding: theme.spacing(6),
  gap: theme.spacing(2),
  color: theme.palette.text.secondary,
  textAlign: 'center',
}));

interface TopCreatorsProps {
  onUserClick?: (userName: string) => void;
}

export function TopCreators({ onUserClick }: TopCreatorsProps) {
  const navigate = useNavigate();
  const { creators, isLoading, error } = useCreatorRanks(true);
  const [sort, setSort] = useState<CreatorSort>('follows');
  const ranked = sortCreators(creators, sort);

  const openUser = (name: string) => {
    if (onUserClick) onUserClick(name);
    else navigate(`/user/${encodeURIComponent(name)}`);
  };

  return (
    <div>
      <SortRow role="group" aria-label="Rank creators by">
        {CREATOR_SORTS.map((option) => (
          <SortButton
            key={option.id}
            type="button"
            $active={sort === option.id}
            aria-pressed={sort === option.id}
            onClick={() => setSort(option.id)}
          >
            {option.label}
          </SortButton>
        ))}
      </SortRow>

      {isLoading ? (
        <EmptyState>
          <CircularProgress />
          <Typography variant="body2" color="text.secondary">
            Counting followers, posts, likes, replies, and reposts
          </Typography>
        </EmptyState>
      ) : error ? (
        <EmptyState>
          <Typography variant="h6">{error}</Typography>
        </EmptyState>
      ) : ranked.length === 0 ? (
        <EmptyState>
          <LeaderboardIcon sx={{ fontSize: 64, opacity: 0.3 }} />
          <Typography variant="h6">No creators for this ranking yet</Typography>
          <Typography variant="body2" color="text.secondary">
            Try another filter. Counts include everything currently published.
          </Typography>
        </EmptyState>
      ) : (
        <Results>
          {ranked.map((creator, index) => (
            <CreatorRow
              key={creator.name}
              type="button"
              onClick={() => openUser(creator.name)}
            >
              <Rank>{index + 1}</Rank>
              <QortalAvatar
                name={creator.name}
                revRingTap
                sx={{ width: 48, height: 48 }}
              >
                {creator.name[0]?.toUpperCase()}
              </QortalAvatar>
              <div style={{ minWidth: 0 }}>
                <Typography fontWeight={750} noWrap>
                  {creator.name}
                </Typography>
                <Typography
                  variant="body2"
                  color="text.secondary"
                  sx={{ whiteSpace: 'normal' }}
                >
                  {creatorStatLabel(creator)}
                </Typography>
              </div>
            </CreatorRow>
          ))}
        </Results>
      )}
    </div>
  );
}
