import type { ReactNode } from 'react';
import { Box, Typography } from '@mui/material';
import { alpha, styled } from '@mui/material/styles';
import { embedFill } from '../styles/theme/theme';
import { EmbedDismissButton } from './EmbedDismissButton';
import { LinkedText } from './LinkedText';

/**
 * Card for content from another Q-App (Subscreen, Q-Tube, Q-Share, Q-Blog…):
 * a branded header, optional media edge to edge, the details, and a footer
 * for reactions and the button that opens the app.
 */
const Card = styled(Box)(({ theme }) => ({
  position: 'relative',
  boxSizing: 'border-box',
  width: '100%',
  maxWidth: 600,
  marginTop: theme.spacing(1),
  overflow: 'hidden',
  borderRadius: 14,
  border: `1px solid ${theme.palette.divider}`,
  backgroundColor: theme.palette.background.paper,
  backgroundImage: embedFill(theme),
  boxShadow:
    theme.palette.mode === 'dark'
      ? '0 6px 18px rgba(0, 0, 0, 0.22)'
      : '0 4px 14px rgba(0, 0, 0, 0.07)',
  containerType: 'inline-size',
}));

const Header = styled('div')<{ $accent: string }>(({ theme, $accent }) => ({
  display: 'flex',
  alignItems: 'center',
  gap: theme.spacing(1),
  minHeight: 44,
  padding: theme.spacing(0.75, 5.5, 0.75, 1.5),
  backgroundImage: `linear-gradient(90deg, ${alpha(
    $accent,
    theme.palette.mode === 'dark' ? 0.16 : 0.1
  )} 0%, ${alpha($accent, 0)} 70%)`,
}));

const Media = styled('div')({
  position: 'relative',
  width: '100%',
  background: '#000',
});

const Body = styled('div')(({ theme }) => ({
  display: 'flex',
  flexDirection: 'column',
  gap: theme.spacing(0.5),
  minWidth: 0,
  padding: theme.spacing(1.5, 1.75, 1.25),
}));

const Footer = styled('div')(({ theme }) => ({
  display: 'flex',
  alignItems: 'center',
  flexWrap: 'wrap',
  gap: theme.spacing(1.25, 1.5),
  padding: theme.spacing(1.25, 1.75, 1.5),
  borderTop: `1px solid ${alpha(theme.palette.divider, 0.8)}`,
}));

export function MediaEmbedCard({
  testId,
  brand,
  brandIcon,
  accent,
  kicker,
  onDismiss,
  media,
  children,
  footer,
}: {
  testId: string;
  brand: string;
  brandIcon: ReactNode;
  /** The app's brand colour: tints the header behind its name. */
  accent: string;
  /** Short context after the brand, such as a genre or category. */
  kicker?: string;
  onDismiss?: () => void;
  /** Edge-to-edge media under the header; cards without it start with text. */
  media?: ReactNode;
  children: ReactNode;
  footer?: ReactNode;
}) {
  return (
    <Card
      data-post-control=""
      data-testid={testId}
      onClick={(event) => event.stopPropagation()}
      onPointerDown={(event) => event.stopPropagation()}
      onMouseDown={(event) => event.stopPropagation()}
      onTouchStart={(event) => event.stopPropagation()}
    >
      <Header $accent={accent}>
        {brandIcon}
        <Typography
          component="span"
          sx={{ fontSize: 13, fontWeight: 750, letterSpacing: '0.01em' }}
        >
          {brand}
        </Typography>
        {kicker ? (
          <Typography
            component="span"
            noWrap
            sx={{
              color: 'text.secondary',
              fontSize: 12.5,
              fontWeight: 550,
              minWidth: 0,
              '&::before': { content: '"·"', mr: 1 },
            }}
          >
            {kicker}
          </Typography>
        ) : null}
        {onDismiss ? <EmbedDismissButton onDismiss={onDismiss} /> : null}
      </Header>
      {media ? <Media>{media}</Media> : null}
      <Body>{children}</Body>
      {footer ? <Footer>{footer}</Footer> : null}
    </Card>
  );
}

/** Title, a byline, and a clamped description for the card body. */
export function MediaEmbedText({
  title,
  byline,
  description,
  linkDescription = false,
}: {
  title: string;
  byline?: ReactNode;
  description?: string;
  /** Make the description's Qortal and web links live. */
  linkDescription?: boolean;
}) {
  return (
    <>
      <Typography
        title={title}
        sx={{
          WebkitBoxOrient: 'vertical',
          WebkitLineClamp: 2,
          display: '-webkit-box',
          fontSize: 17,
          fontWeight: 750,
          lineHeight: 1.3,
          overflow: 'hidden',
          overflowWrap: 'anywhere',
        }}
      >
        {title}
      </Typography>
      {byline ? (
        <Typography
          component="div"
          sx={{
            alignItems: 'center',
            color: 'text.secondary',
            display: 'flex',
            flexWrap: 'wrap',
            fontSize: 13,
            gap: 0.75,
          }}
        >
          {byline}
        </Typography>
      ) : null}
      {description ? (
        <Typography
          sx={{
            WebkitBoxOrient: 'vertical',
            WebkitLineClamp: 3,
            color: 'text.secondary',
            display: '-webkit-box',
            fontSize: 13.5,
            lineHeight: 1.5,
            mt: 0.5,
            overflow: 'hidden',
            overflowWrap: 'anywhere',
            whiteSpace: 'pre-line',
          }}
        >
          {linkDescription ? <LinkedText text={description} /> : description}
        </Typography>
      ) : null}
    </>
  );
}
