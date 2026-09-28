import { useEffect, useState, type ReactElement, type ReactNode } from 'react';
import { Box, CircularProgress, Tooltip, Typography } from '@mui/material';
import {
  formatQort,
  loadQTubeSuperLikeMessage,
  type QTubeSuperLike,
} from '../utils/qtubeStats';
import { QortalAvatar } from './QortalAvatar';
import { QortalDisplayName } from './QortalDisplayName';

const LIST_MAX_HEIGHT = 280;

function Person({ name, aside }: { name: string; aside?: ReactNode }) {
  return (
    <Box sx={{ alignItems: 'center', display: 'flex', gap: 1, minWidth: 0 }}>
      <QortalAvatar name={name} sx={{ width: 24, height: 24, fontSize: 11 }} />
      <Typography
        component="span"
        noWrap
        sx={{ flex: 1, fontSize: 13, fontWeight: 700, minWidth: 0 }}
      >
        <QortalDisplayName name={name} />
      </Typography>
      {aside}
    </Box>
  );
}

function SuperLikeMessage({ like }: { like: QTubeSuperLike }) {
  const known = like.message !== undefined || !like.identifier;
  const [message, setMessage] = useState<string | null>(
    known ? like.message || '' : null
  );

  useEffect(() => {
    if (known) return;
    let cancelled = false;
    loadQTubeSuperLikeMessage(like.name, like.identifier).then(
      (text) => {
        if (!cancelled) setMessage(text);
      },
      () => {
        if (!cancelled) setMessage('');
      }
    );
    return () => {
      cancelled = true;
    };
  }, [known, like.identifier, like.name]);

  if (message === null) {
    return (
      <CircularProgress
        size={12}
        thickness={5}
        aria-label="Loading message"
        sx={{ ml: 4, mt: 0.5 }}
      />
    );
  }
  if (!message) return null;
  return (
    <Typography
      sx={{
        color: 'text.secondary',
        fontSize: 12.5,
        lineHeight: 1.4,
        ml: 4,
        mt: 0.25,
        overflowWrap: 'anywhere',
        whiteSpace: 'pre-wrap',
      }}
    >
      {message}
    </Typography>
  );
}

function Panel({
  hint,
  heading,
  children,
}: {
  hint: string;
  heading?: string;
  children?: ReactNode;
}) {
  return (
    <Box
      onClick={(event) => event.stopPropagation()}
      onPointerDown={(event) => event.stopPropagation()}
      sx={{ minWidth: 200, py: 1 }}
    >
      <Typography sx={{ color: 'text.secondary', fontSize: 12, px: 1.5 }}>
        {hint}
      </Typography>
      {heading ? (
        <>
          <Typography sx={{ fontSize: 12.5, fontWeight: 800, mt: 1, px: 1.5 }}>
            {heading}
          </Typography>
          <Box
            sx={{
              display: 'flex',
              flexDirection: 'column',
              gap: 0.75,
              maxHeight: LIST_MAX_HEIGHT,
              mt: 0.75,
              overflowY: 'auto',
              overscrollBehavior: 'contain',
              px: 1.5,
            }}
          >
            {children}
          </Box>
        </>
      ) : null}
    </Box>
  );
}

function RichTooltip({
  title,
  children,
}: {
  title: ReactNode;
  children: ReactElement;
}) {
  return (
    <Tooltip
      arrow
      placement="top"
      title={title}
      slotProps={{
        tooltip: {
          sx: {
            bgcolor: 'background.paper',
            border: 1,
            borderColor: 'divider',
            borderRadius: 2,
            boxShadow: '0 8px 24px rgba(0, 0, 0, 0.28)',
            color: 'text.primary',
            maxWidth: 320,
            p: 0,
          },
        },
        arrow: {
          sx: {
            color: 'background.paper',
            '&::before': { border: 1, borderColor: 'divider' },
          },
        },
      }}
    >
      {children}
    </Tooltip>
  );
}

/** Hover a Q-Tube like count to see who liked the video. */
export function QTubeLikersTooltip({
  hint,
  likers,
  capped,
  children,
}: {
  hint: string;
  likers: string[];
  capped: boolean;
  children: ReactElement;
}) {
  return (
    <RichTooltip
      title={
        <Panel hint={hint} heading={likers.length ? 'Liked by' : undefined}>
          {likers.map((name) => (
            <Person key={name} name={name} />
          ))}
          {capped ? (
            <Typography sx={{ color: 'text.secondary', fontSize: 12 }}>
              and more on Q-Tube
            </Typography>
          ) : null}
        </Panel>
      }
    >
      {children}
    </RichTooltip>
  );
}

/** Hover a SuperLike count to see who sent one, how much, and their message. */
export function QTubeSuperLikersTooltip({
  hint,
  superLikers,
  children,
}: {
  hint: string;
  superLikers: QTubeSuperLike[];
  children: ReactElement;
}) {
  return (
    <RichTooltip
      title={
        <Panel
          hint={hint}
          heading={superLikers.length ? 'SuperLiked by' : undefined}
        >
          {superLikers.map((like, index) => (
            <Box
              key={like.identifier || `${like.name}-${index}`}
              data-testid="qtube-superliker"
            >
              <Person
                name={like.name}
                aside={
                  <Typography
                    component="span"
                    sx={{
                      color: (theme) =>
                        theme.palette.mode === 'dark' ? '#E4B83F' : '#9A6F00',
                      flexShrink: 0,
                      fontSize: 12,
                      fontWeight: 800,
                    }}
                  >
                    {formatQort(like.amount)} QORT
                  </Typography>
                }
              />
              <SuperLikeMessage like={like} />
            </Box>
          ))}
        </Panel>
      }
    >
      {children}
    </RichTooltip>
  );
}
