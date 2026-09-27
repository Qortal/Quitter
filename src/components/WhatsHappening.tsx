import { styled } from '@mui/system';
import { accentWash } from '../styles/theme/theme';
import { Typography, CircularProgress, Box } from '@mui/material';
import TagIcon from '@mui/icons-material/Tag';
import { useHashtagTrends } from '../hooks/useHashtagTrends';
import { formatMentionCount } from '../utils/hashtagTrends';

const TrendsContainer = styled('div', {
  shouldForwardProp: (prop) => prop !== '$page',
})<{ $page?: boolean }>(({ theme, $page }) => ({
  backgroundColor: theme.palette.background.paper,
  borderRadius: theme.spacing(2),
  overflow: 'hidden',
  marginBottom: $page ? 0 : theme.spacing(2),
  border: `1px solid ${theme.palette.divider}`,
  boxShadow:
    theme.palette.mode === 'dark'
      ? '0 2px 8px rgba(0, 0, 0, 0.3)'
      : '0 2px 8px rgba(0, 0, 0, 0.06)',
  display: 'flex',
  flexDirection: 'column',
  maxHeight: $page ? 'none' : 420,
}));

const TrendsHeader = styled('div')(({ theme }) => ({
  padding: theme.spacing(2, 2),
  fontWeight: 700,
  fontSize: '20px',
  borderBottom: `1px solid ${theme.palette.divider}`,
  background: `linear-gradient(135deg, ${accentWash(theme, 0.1)}, ${accentWash(theme, 0.05)})`,
  flexShrink: 0,
}));

const TrendsList = styled('div', {
  shouldForwardProp: (prop) => prop !== '$page',
})<{ $page?: boolean }>(({ theme, $page }) => ({
  overflowY: $page ? 'visible' : 'auto',
  overflowX: 'hidden',
  flex: '1 1 auto',
  minHeight: 0,
  maxHeight: $page ? 'none' : 356,
  scrollbarWidth: 'thin',
  scrollbarColor: `${accentWash(theme, 0.42)} transparent`,
  '&::-webkit-scrollbar': {
    width: 6,
  },
  '&::-webkit-scrollbar-thumb': {
    borderRadius: 6,
    backgroundColor: accentWash(theme, 0.42),
  },
}));

const TrendItem = styled('button')(({ theme }) => ({
  width: '100%',
  display: 'flex',
  alignItems: 'center',
  gap: theme.spacing(1),
  padding: theme.spacing(1.25, 2),
  border: 'none',
  borderBottom: `1px solid ${theme.palette.divider}`,
  background: 'transparent',
  cursor: 'pointer',
  textAlign: 'left',
  color: theme.palette.text.primary,
  transition: 'background-color 0.15s ease, box-shadow 0.15s ease',
  '&:last-of-type': {
    borderBottom: 'none',
  },
  '&:hover': {
    backgroundColor: accentWash(theme, 0.06),
    boxShadow: `inset 3px 0 0 ${theme.palette.primary.main}`,
  },
}));

const LoadingContainer = styled(Box)(({ theme }) => ({
  display: 'flex',
  justifyContent: 'center',
  alignItems: 'center',
  padding: theme.spacing(4),
}));

const EmptyState = styled(Box)(({ theme }) => ({
  display: 'flex',
  flexDirection: 'column',
  alignItems: 'center',
  justifyContent: 'center',
  padding: theme.spacing(4),
  color: theme.palette.text.secondary,
  textAlign: 'center',
}));

interface WhatsHappeningProps {
  onTrendClick?: (trend: string) => void;
  heading?: string;
  layout?: 'panel' | 'page';
}

export function WhatsHappening({
  onTrendClick = () => {},
  heading = "What's happening",
  layout = 'panel',
}: WhatsHappeningProps) {
  const { trends, isLoading, error } = useHashtagTrends();

  return (
    <TrendsContainer $page={layout === 'page'}>
      <TrendsHeader>{heading}</TrendsHeader>

      {isLoading ? (
        <LoadingContainer>
          <CircularProgress size={24} />
        </LoadingContainer>
      ) : error ? (
        <EmptyState>
          <Typography variant="body2" color="text.secondary">
            {error}
          </Typography>
        </EmptyState>
      ) : trends.length === 0 ? (
        <EmptyState>
          <Typography variant="body2" color="text.secondary">
            No trending topics yet
          </Typography>
          <Typography variant="caption" color="text.secondary" sx={{ mt: 1 }}>
            Check back later for updates
          </Typography>
        </EmptyState>
      ) : (
        <TrendsList
          $page={layout === 'page'}
          data-testid="whats-happening-list"
          aria-label="Trending hashtags"
        >
          {trends.map((trend) => (
            <TrendItem
              key={trend.topic}
              type="button"
              onClick={() => onTrendClick(trend.topic)}
            >
              <TagIcon
                sx={{
                  fontSize: 18,
                  color: 'primary.main',
                  flexShrink: 0,
                }}
              />
              <Box sx={{ minWidth: 0 }}>
                <Typography
                  variant="body1"
                  fontWeight={700}
                  sx={{
                    overflow: 'hidden',
                    textOverflow: 'ellipsis',
                    whiteSpace: 'nowrap',
                  }}
                >
                  {trend.topic}
                </Typography>
                <Typography variant="caption" color="text.secondary">
                  {formatMentionCount(trend.posts)}
                </Typography>
              </Box>
            </TrendItem>
          ))}
        </TrendsList>
      )}
    </TrendsContainer>
  );
}
