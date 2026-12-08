import { Box, Typography } from '@mui/material';
import { alpha } from '@mui/material/styles';
import SportsScoreRoundedIcon from '@mui/icons-material/SportsScoreRounded';
import { MediaEmbedCard } from './MediaEmbedCard';
import { QortalAvatar } from './QortalAvatar';
import { QortalDisplayName } from './QortalDisplayName';
import {
  AppIcon,
  LoadingBody,
  OpenButton,
  Unavailable,
  useLoaded,
} from './qappCardParts';
import {
  americanOdds,
  kickoffLabel,
  loadBookieBoard,
  type BookieBoard,
  type BookieGame,
  type BookieLink,
} from '../utils/qappBookie';

const BOOKIE_ACCENT = '#16A34A';
/** Games a card lists. */
const SHOWN_GAMES = 3;

const DESCRIPTIONS: Record<BookieLink['app'], string> = {
  Bookie: 'Sports book & prediction market making',
  'Bookie Pro': 'Sports betting',
};

function GameRow({ game, showBook }: { game: BookieGame; showBook: boolean }) {
  return (
    <Box
      data-testid="bookie-game"
      sx={{
        border: '1px solid',
        borderColor: 'divider',
        borderRadius: '12px',
        overflow: 'hidden',
      }}
    >
      <Box
        sx={{
          alignItems: 'center',
          bgcolor: (theme) =>
            alpha(BOOKIE_ACCENT, theme.palette.mode === 'dark' ? 0.12 : 0.07),
          display: 'flex',
          gap: 1,
          px: 1.25,
          py: 0.6,
        }}
      >
        {game.sport ? (
          <Typography
            component="span"
            sx={{
              bgcolor: BOOKIE_ACCENT,
              borderRadius: '6px',
              color: '#fff',
              fontSize: 11,
              fontWeight: 800,
              letterSpacing: '0.03em',
              lineHeight: 1,
              px: 0.75,
              py: 0.4,
            }}
          >
            {game.sport}
          </Typography>
        ) : null}
        <Typography
          noWrap
          sx={{ color: 'text.secondary', fontSize: 12.5, fontWeight: 650 }}
        >
          {kickoffLabel(game.time)}
        </Typography>
        {showBook ? (
          <Typography
            noWrap
            sx={{
              color: 'text.secondary',
              fontSize: 12,
              ml: 'auto',
              minWidth: 0,
            }}
          >
            by <QortalDisplayName name={game.publisher} />
          </Typography>
        ) : null}
      </Box>
      {game.sides.map((side) => (
        <Box
          key={side.team}
          sx={{
            alignItems: 'center',
            borderTop: '1px solid',
            borderColor: 'divider',
            display: 'flex',
            gap: 1.25,
            px: 1.25,
            py: 0.6,
          }}
        >
          <Typography
            sx={{
              flex: 1,
              fontSize: 13.5,
              fontWeight: 650,
              lineHeight: 1.3,
              minWidth: 0,
              overflowWrap: 'anywhere',
            }}
          >
            {side.team}
            {side.team === game.home && game.away ? (
              <Box
                component="span"
                sx={{
                  color: 'text.secondary',
                  fontSize: 11.5,
                  fontWeight: 550,
                  ml: 0.75,
                }}
              >
                home
              </Box>
            ) : null}
          </Typography>
          <Box sx={{ flexShrink: 0, textAlign: 'right' }}>
            <Typography
              sx={{
                fontSize: 14,
                fontVariantNumeric: 'tabular-nums',
                fontWeight: 800,
                lineHeight: 1.2,
              }}
            >
              {americanOdds(side.odds)}
            </Typography>
            <Typography
              sx={{ color: 'text.secondary', fontSize: 11, lineHeight: 1.2 }}
            >
              max {side.maximum.toLocaleString()} QORT
            </Typography>
          </Box>
        </Box>
      ))}
    </Box>
  );
}

export function BookieCard({
  link,
  onDismiss,
}: {
  link: BookieLink;
  onDismiss?: () => void;
}) {
  const { loading, value } = useLoaded<BookieBoard>(
    () => loadBookieBoard(link.app),
    link.app
  );
  const games = value?.games || [];
  const books = [...new Set(games.map((game) => game.publisher))];
  const oneBook = books.length === 1 ? books[0] : null;
  return (
    <MediaEmbedCard
      testId="bookie-card"
      brand={link.app}
      brandIcon={<AppIcon name={link.app} />}
      accent={BOOKIE_ACCENT}
      kicker={DESCRIPTIONS[link.app]}
      onDismiss={onDismiss}
      footer={
        <>
          {value ? (
            <Typography
              sx={{ color: 'text.secondary', fontSize: 13, fontWeight: 650 }}
            >
              {value.openLines
                ? `${value.openLines} open ${value.openLines === 1 ? 'line' : 'lines'} · ${games.length} ${games.length === 1 ? 'game' : 'games'}`
                : 'No open lines'}
            </Typography>
          ) : null}
          <OpenButton url={link.url} label={`Open ${link.app}`} />
        </>
      }
    >
      {loading ? (
        <LoadingBody />
      ) : !value ? (
        <Unavailable text="The betting lines could not be loaded right now." />
      ) : !games.length ? (
        <Unavailable text="No lines are open right now." />
      ) : (
        <>
          <Typography
            sx={{
              alignItems: 'center',
              display: 'flex',
              fontSize: 14,
              fontWeight: 750,
              gap: 0.75,
            }}
          >
            <SportsScoreRoundedIcon
              sx={{ color: BOOKIE_ACCENT, fontSize: 19 }}
            />
            Next games
          </Typography>
          <Box sx={{ display: 'grid', gap: 1, mt: 0.5 }}>
            {games.slice(0, SHOWN_GAMES).map((game) => (
              <GameRow
                key={`${game.publisher}:${game.time}:${game.home}:${game.away}`}
                game={game}
                showBook={!oneBook}
              />
            ))}
          </Box>
          {games.length > SHOWN_GAMES ? (
            <Typography
              sx={{ color: 'text.secondary', fontSize: 12.5, mt: 0.25 }}
            >
              +{games.length - SHOWN_GAMES} more{' '}
              {games.length - SHOWN_GAMES === 1 ? 'game' : 'games'}
            </Typography>
          ) : null}
          <Box
            sx={{
              alignItems: 'center',
              color: 'text.secondary',
              display: 'flex',
              flexWrap: 'wrap',
              fontSize: 12.5,
              gap: 0.75,
              mt: 0.75,
            }}
          >
            {oneBook ? (
              <>
                <QortalAvatar
                  name={oneBook}
                  sx={{ width: 18, height: 18, fontSize: 10 }}
                />
                <span>
                  Lines by{' '}
                  <Box
                    component="span"
                    sx={{ color: 'text.primary', fontWeight: 650 }}
                  >
                    <QortalDisplayName name={oneBook} />
                  </Box>
                  , who holds the stakes and pays winners directly. Nothing is
                  held in escrow.
                </span>
              </>
            ) : (
              <span>
                Each bookmaker holds the stakes and pays winners directly.
                Nothing is held in escrow.
              </span>
            )}
          </Box>
        </>
      )}
    </MediaEmbedCard>
  );
}
