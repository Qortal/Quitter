import { createPortal } from 'react-dom';
import { Box, ButtonBase, Typography, Avatar } from '@mui/material';
import { styled } from '@mui/system';
import ArrowUpwardIcon from '@mui/icons-material/ArrowUpward';

const Notice = styled(ButtonBase)({
  marginLeft: 'auto',
  flexShrink: 0,
  borderRadius: 999,
  overflow: 'hidden',
  '@media (max-width: 1000px)': {
    display: 'none',
  },
});

const FullChip = styled(Box)(({ theme }) => ({
  padding: '6px 12px',
  display: 'flex',
  alignItems: 'center',
  gap: theme.spacing(0.75),
  borderRadius: 999,
  background: theme.palette.primary.main,
  color: theme.palette.primary.contrastText,
  boxShadow: `0 2px 8px ${theme.palette.primary.main}66`,
}));

const FloatingNotice = styled(ButtonBase)(({ theme }) => ({
  display: 'none',
  position: 'fixed',
  top: 'calc(env(safe-area-inset-top, 0px) + 12px)',
  left: '50%',
  transform: 'translateX(-50%)',
  zIndex: 1200,
  alignItems: 'center',
  gap: 8,
  height: 40,
  padding: '0 14px 0 10px',
  borderRadius: 999,
  background: theme.palette.primary.main,
  color: theme.palette.primary.contrastText,
  boxShadow: '0 6px 18px rgba(0, 0, 0, 0.28)',
  fontSize: 15,
  fontWeight: 800,
  letterSpacing: '-0.01em',
  lineHeight: 1,
  whiteSpace: 'nowrap',
  '@media (max-width: 1000px)': {
    display: 'inline-flex',
  },
}));

const AvatarGroup = styled(Box)({
  display: 'flex',
  alignItems: 'center',
});

const StyledAvatar = styled(Avatar)(({ theme }) => ({
  width: 26,
  height: 26,
  border: `2px solid ${theme.palette.primary.contrastText}`,
  marginLeft: -8,
  fontSize: 11,
  fontWeight: 700,
  '&:first-of-type': {
    marginLeft: 0,
  },
}));

function faceNames(names: string[]): string[] {
  return [...new Set(names.filter(Boolean))].slice(0, 3);
}

function Faces({ names }: { names: string[] }) {
  const faces = faceNames(names);
  if (!faces.length) return null;
  return (
    <AvatarGroup>
      {faces.map((user, index) => (
        <StyledAvatar
          key={user}
          src={`/arbitrary/THUMBNAIL/${encodeURIComponent(user)}/qortal_avatar?apiVersion=2`}
          alt={user}
          sx={{ zIndex: faces.length - index }}
        >
          {user.charAt(0).toUpperCase()}
        </StyledAvatar>
      ))}
    </AvatarGroup>
  );
}

export function NewPostsNotice({
  names,
  onClick,
  top = 12,
}: {
  names: string[];
  onClick: () => void;
  /** Pixels below the safe area. Feed raises this while the header is on screen. */
  top?: number;
}) {
  const floating =
    typeof document === 'undefined'
      ? null
      : createPortal(
          <FloatingNotice
            className="new-posts-float"
            data-testid="new-posts-float"
            aria-label="View new posts"
            onClick={onClick}
            style={{
              top: `calc(env(safe-area-inset-top, 0px) + ${top}px)`,
            }}
          >
            <ArrowUpwardIcon sx={{ fontSize: 18 }} />
            <Faces names={names} />
            posted
          </FloatingNotice>,
          document.body
        );

  return (
    <>
      <Notice
        data-testid="new-posts-notice"
        aria-label="New posts"
        onClick={onClick}
      >
        <FullChip className="new-posts-full" data-testid="new-posts-full">
          <Faces names={names} />
          <ArrowUpwardIcon sx={{ fontSize: 16 }} />
          <Typography
            variant="body2"
            fontWeight={700}
            sx={{ fontSize: 13, color: 'inherit' }}
          >
            New posts
          </Typography>
        </FullChip>
      </Notice>
      {floating}
    </>
  );
}
