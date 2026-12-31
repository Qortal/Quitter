import { useMemo, useRef, useState } from 'react';
import { styled } from '@mui/system';
import { useNavigate } from 'react-router-dom';
import { CircularProgress, Typography } from '@mui/material';
import LeaderboardIcon from '@mui/icons-material/Leaderboard';
import SearchIcon from '@mui/icons-material/Search';
import { useGlobal } from 'qapp-core';
import { QortalAvatar } from '../QortalAvatar';
import { BioText } from '../BioText';
import { pressable } from '../../styles/pressable';
import { useCreatorRanks } from '../../hooks/useCreatorRanks';
import { useFetchProfile } from '../../hooks/useFetchProfile';
import { useIntersectionObserver } from '../../hooks/useIntersectionObserver';
import {
  CREATOR_SORTS,
  creatorStatLabel,
  otherPeople,
  searchCreators,
  sortCreators,
  type CreatorRank,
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

// A search shows creators, then other people, each under a heading.
const Group = styled('section')(({ theme }) => ({
  display: 'flex',
  flexDirection: 'column',
  gap: theme.spacing(1.25),
  '& + &': { marginTop: theme.spacing(3) },
}));

const GroupHeading = styled('h2')(({ theme }) => ({
  display: 'flex',
  alignItems: 'center',
  gap: theme.spacing(1),
  margin: theme.spacing(0, 0, 0.25),
  fontSize: 13,
  fontWeight: 750,
  letterSpacing: '0.06em',
  textTransform: 'uppercase',
  color: theme.palette.text.secondary,
}));

const Waiting = styled('div')(({ theme }) => ({
  display: 'flex',
  alignItems: 'center',
  gap: theme.spacing(1.25),
  padding: theme.spacing(1.5),
  color: theme.palette.text.secondary,
}));

const You = styled('span')(({ theme }) => ({
  marginLeft: 'auto',
  flexShrink: 0,
  padding: '4px 12px',
  borderRadius: 12,
  backgroundColor: theme.palette.primary.main,
  color: theme.palette.primary.contrastText,
  fontSize: 12,
  fontWeight: 650,
}));

function CreatorResult({
  creator,
  rank,
  onOpen,
}: {
  creator: CreatorRank;
  rank: number | null;
  onOpen: (name: string) => void;
}) {
  return (
    <CreatorRow type="button" onClick={() => onOpen(creator.name)}>
      <Rank aria-label={rank === null ? 'Not ranked' : undefined}>
        {rank ?? '–'}
      </Rank>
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
  );
}

// Someone a name search found who hasn't posted on Torq: their bio, once
// the row comes near the screen.
function PersonResult({
  name,
  you,
  onOpen,
}: {
  name: string;
  you: boolean;
  onOpen: (name: string) => void;
}) {
  const rowRef = useRef<HTMLButtonElement>(null);
  const near = useIntersectionObserver(rowRef, {
    rootMargin: '240px',
    triggerOnce: true,
  });
  const { profile } = useFetchProfile(name, { fetchOnMount: near });
  return (
    <CreatorRow
      ref={rowRef}
      type="button"
      data-testid="discover-person"
      onClick={() => onOpen(name)}
    >
      <QortalAvatar name={name} revRingTap sx={{ width: 48, height: 48 }}>
        {name[0]?.toUpperCase()}
      </QortalAvatar>
      <div style={{ minWidth: 0 }}>
        <Typography fontWeight={750} noWrap>
          {name}
        </Typography>
        {profile?.bio ? (
          <Typography
            variant="body2"
            color="text.secondary"
            sx={{
              overflow: 'hidden',
              display: '-webkit-box',
              WebkitLineClamp: 2,
              WebkitBoxOrient: 'vertical',
              whiteSpace: 'pre-wrap',
            }}
          >
            <BioText text={profile.bio} />
          </Typography>
        ) : (
          <Typography variant="body2" color="text.secondary" noWrap>
            @{name}
          </Typography>
        )}
      </div>
      {you ? <You>You</You> : null}
    </CreatorRow>
  );
}

interface TopCreatorsProps {
  onUserClick?: (userName: string) => void;
  /** What the search field holds: creators by that name, then others. */
  query?: string;
  /** The names a name search found for the query. */
  names?: string[];
  namesLoading?: boolean;
}

export function TopCreators({
  onUserClick,
  query = '',
  names = [],
  namesLoading = false,
}: TopCreatorsProps) {
  const navigate = useNavigate();
  const { auth } = useGlobal();
  const { creators, isLoading, error } = useCreatorRanks(true);
  const [sort, setSort] = useState<CreatorSort>('follows');
  const searching = Boolean(query.trim());
  const ranked = useMemo(
    () => (searching ? [] : sortCreators(creators, sort)),
    [creators, searching, sort]
  );
  const matches = useMemo(
    () => searchCreators(creators, sort, query),
    [creators, query, sort]
  );
  const people = useMemo(
    () => otherPeople(names, creators, query),
    [creators, names, query]
  );

  const openUser = (name: string) => {
    if (onUserClick) onUserClick(name);
    else navigate(`/user/${encodeURIComponent(name)}`);
  };

  const sortRow = (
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
  );

  if (searching) {
    const found = matches.length > 0 || people.length > 0;
    return (
      <div>
        {sortRow}

        {isLoading || matches.length > 0 ? (
          <Group aria-labelledby="discover-creators-heading">
            <GroupHeading id="discover-creators-heading">Creators</GroupHeading>
            {isLoading ? (
              <Waiting>
                <CircularProgress size={18} />
                <Typography variant="body2">Counting followers</Typography>
              </Waiting>
            ) : (
              matches.map(({ creator, rank }) => (
                <CreatorResult
                  key={creator.name}
                  creator={creator}
                  rank={rank}
                  onOpen={openUser}
                />
              ))
            )}
          </Group>
        ) : null}

        {people.length > 0 || (namesLoading && !found) ? (
          <Group aria-labelledby="discover-people-heading">
            <GroupHeading id="discover-people-heading">
              More people
              {namesLoading ? <CircularProgress size={12} /> : null}
            </GroupHeading>
            {people.map((name) => (
              <PersonResult
                key={name}
                name={name}
                you={name === auth?.name}
                onOpen={openUser}
              />
            ))}
          </Group>
        ) : null}

        {!found && !isLoading && !namesLoading ? (
          <EmptyState>
            <SearchIcon sx={{ fontSize: 64, opacity: 0.3 }} />
            <Typography variant="h6">No one found</Typography>
            <Typography variant="body2" color="text.secondary">
              {error ?? 'Try another name'}
            </Typography>
          </EmptyState>
        ) : null}
      </div>
    );
  }

  return (
    <div>
      {sortRow}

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
            <CreatorResult
              key={creator.name}
              creator={creator}
              rank={index + 1}
              onOpen={openUser}
            />
          ))}
        </Results>
      )}
    </div>
  );
}
