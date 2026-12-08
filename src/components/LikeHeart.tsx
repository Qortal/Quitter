import { useEffect, useRef, useState } from 'react';
import { Box } from '@mui/material';
import FavoriteIcon from '@mui/icons-material/Favorite';
import FavoriteBorderIcon from '@mui/icons-material/FavoriteBorder';

const POP_MS = 460;

function prefersReducedMotion() {
  return (
    typeof window.matchMedia === 'function' &&
    window.matchMedia('(prefers-reduced-motion: reduce)').matches
  );
}

export function LikeHeart({
  liked,
  burst,
  emoji,
  pending = false,
}: {
  liked: boolean;
  burst: number;
  /** Shown lighter while Hub is still saving the like or unlike. */
  pending?: boolean;
  /**
   * Shown instead of the heart (a Rev can pick its own): in colour once
   * liked, greyed out before. Size it with `.like-emoji`.
   */
  emoji?: string;
}) {
  const seen = useRef(burst);
  const wasLiked = useRef(liked);
  const [play, setPlay] = useState(false);
  const [release, setRelease] = useState(false);

  useEffect(() => {
    if (burst === seen.current) return;
    seen.current = burst;
    if (!liked || prefersReducedMotion()) return;
    setPlay(true);
    const timer = window.setTimeout(() => setPlay(false), POP_MS);
    return () => window.clearTimeout(timer);
  }, [burst, liked]);

  useEffect(() => {
    const likedBefore = wasLiked.current;
    wasLiked.current = liked;
    if (!likedBefore || liked || prefersReducedMotion()) return;
    setRelease(true);
    const timer = window.setTimeout(() => setRelease(false), 280);
    return () => window.clearTimeout(timer);
  }, [liked]);

  return (
    <Box
      component="span"
      data-testid="like-heart"
      data-burst={play ? 'true' : undefined}
      data-release={release ? 'true' : undefined}
      data-pending={pending ? 'true' : undefined}
      sx={{
        position: 'relative',
        opacity: pending ? 0.45 : 1,
        transition: 'opacity 0.2s ease',
        display: 'inline-flex',
        alignItems: 'center',
        justifyContent: 'center',
        lineHeight: 0,
        '@keyframes torqLikePop': {
          '0%': { transform: 'scale(0.6)' },
          '42%': { transform: 'scale(1.34) rotate(-8deg)' },
          '70%': { transform: 'scale(0.92) rotate(2deg)' },
          '100%': { transform: 'scale(1) rotate(0deg)' },
        },
        '@keyframes torqLikeRing': {
          '0%': { transform: 'scale(0.45)', opacity: 0.65 },
          '100%': { transform: 'scale(1.85)', opacity: 0 },
        },
        '@keyframes torqLikeRelease': {
          '0%': { opacity: 1, transform: 'scale(1)' },
          '100%': { opacity: 0, transform: 'scale(0.72)' },
        },
        ...(play
          ? {
              animation: `torqLikePop ${POP_MS}ms cubic-bezier(0.2, 0.85, 0.2, 1)`,
              '&::before': {
                content: '""',
                position: 'absolute',
                inset: -3,
                borderRadius: '50%',
                border: '2px solid currentColor',
                pointerEvents: 'none',
                animation: `torqLikeRing ${POP_MS}ms ease-out forwards`,
              },
            }
          : {}),
        '& .like-emoji': {
          fontSize: 20,
          lineHeight: 1,
          transition: 'filter 0.2s ease, opacity 0.2s ease',
        },
        '& .like-emoji[data-liked="false"]': {
          filter: 'grayscale(1) brightness(1.5)',
          opacity: 0.75,
        },
        '& .like-emoji[data-release]': {
          position: 'absolute',
          animation: 'torqLikeRelease 280ms ease forwards',
        },
        '@media (prefers-reduced-motion: reduce)': {
          animation: 'none',
          '&::before': {
            animation: 'none',
            opacity: 0,
          },
        },
      }}
    >
      {emoji ? (
        <span
          className="like-emoji"
          data-liked={liked ? 'true' : 'false'}
          data-testid="like-emoji"
        >
          {emoji}
        </span>
      ) : liked ? (
        <FavoriteIcon fontSize="small" />
      ) : (
        <FavoriteBorderIcon fontSize="small" />
      )}
      {release ? (
        emoji ? (
          <span className="like-emoji" data-release="" aria-hidden>
            {emoji}
          </span>
        ) : (
          <FavoriteIcon
            fontSize="small"
            sx={{
              position: 'absolute',
              animation: 'torqLikeRelease 280ms ease forwards',
            }}
          />
        )
      ) : null}
    </Box>
  );
}
