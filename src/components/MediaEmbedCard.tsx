import { useEffect, useRef, useState, type ReactNode } from 'react';
import { Box, ButtonBase, Typography } from '@mui/material';
import { alpha, styled } from '@mui/material/styles';
import { embedFill } from '../styles/theme/theme';
import { EmbedDismissButton } from './EmbedDismissButton';
import { LinkedText } from './LinkedText';
import {
  Tqc1CommentsButton,
  type Tqc1CommentsTarget,
} from './tqc1/Tqc1CommentsButton';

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
  // Its own theme's text, not the page's: a card can be darker than the feed.
  color: theme.palette.text.primary,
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
  dismissLabel,
  media,
  children,
  footer,
  comments,
}: {
  testId: string;
  brand: string;
  brandIcon: ReactNode;
  /** The app's brand colour: tints the header behind its name. */
  accent: string;
  /** Short context after the brand, such as a genre or category. */
  kicker?: string;
  onDismiss?: () => void;
  dismissLabel?: string;
  /** Edge-to-edge media under the header; cards without it start with text. */
  media?: ReactNode;
  /** The details; a card whose media says it all leaves them out. */
  children?: ReactNode;
  footer?: ReactNode;
  /** The item's Torq Standard comment thread: a count at the start of the footer. */
  comments?: Tqc1CommentsTarget | null;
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
          noWrap
          sx={{
            // The name keeps its one line; the words after it are cut first.
            flexShrink: kicker ? 0 : 1,
            fontSize: 13,
            fontWeight: 750,
            letterSpacing: '0.01em',
            maxWidth: kicker ? '70%' : undefined,
            minWidth: 0,
          }}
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
        {onDismiss ? (
          <EmbedDismissButton onDismiss={onDismiss} label={dismissLabel} />
        ) : null}
      </Header>
      {media ? <Media>{media}</Media> : null}
      {children === undefined || children === null ? null : (
        <Body>{children}</Body>
      )}
      {footer || comments ? (
        <Footer>
          {comments ? (
            <Tqc1CommentsButton target={comments} accent={accent} />
          ) : null}
          {footer}
        </Footer>
      ) : null}
    </Card>
  );
}

const DESCRIPTION_LINES = 3;

/**
 * The description, clamped to three lines. An expandable one that runs longer
 * offers Show more, and Show less once open.
 */
export function EmbedDescription({
  description,
  linkDescription,
  expandable,
}: {
  description: string;
  linkDescription: boolean;
  expandable: boolean;
}) {
  const textRef = useRef<HTMLParagraphElement | null>(null);
  const [expanded, setExpanded] = useState(false);
  const [clipped, setClipped] = useState(false);

  // Only a description the clamp actually cuts gets the button; the card's
  // width can change what fits, so look again on a resize. The observer's
  // first report comes after the browser lays the card out, so mounting a
  // page of cards doesn't stop to lay the page out for each one.
  useEffect(() => {
    const text = textRef.current;
    if (!expandable || expanded || !text) return;
    const check = () => setClipped(text.scrollHeight - text.clientHeight > 1);
    if (typeof ResizeObserver === 'undefined') {
      check();
      return;
    }
    const observer = new ResizeObserver(check);
    observer.observe(text);
    return () => observer.disconnect();
  }, [description, expandable, expanded]);

  return (
    <>
      <Typography
        ref={textRef}
        data-testid="embed-description"
        sx={{
          color: 'text.secondary',
          fontSize: 13.5,
          lineHeight: 1.5,
          mt: 0.5,
          overflowWrap: 'anywhere',
          whiteSpace: 'pre-line',
          ...(expanded
            ? {}
            : {
                WebkitBoxOrient: 'vertical',
                WebkitLineClamp: DESCRIPTION_LINES,
                display: '-webkit-box',
                overflow: 'hidden',
              }),
        }}
      >
        {linkDescription ? <LinkedText text={description} /> : description}
      </Typography>
      {expandable && (clipped || expanded) ? (
        <ButtonBase
          aria-expanded={expanded}
          onClick={(event) => {
            event.stopPropagation();
            setExpanded((open) => !open);
          }}
          sx={{
            alignSelf: 'flex-start',
            borderRadius: 1,
            color: 'primary.main',
            fontSize: 13,
            fontWeight: 650,
            px: 0.25,
            '&:hover': { textDecoration: 'underline' },
          }}
        >
          {expanded ? 'Show less' : 'Show more'}
        </ButtonBase>
      ) : null}
    </>
  );
}

/** Title, a byline, and a clamped description for the card body. */
export function MediaEmbedText({
  title,
  byline,
  description,
  linkDescription = false,
  expandable = false,
}: {
  title: string;
  byline?: ReactNode;
  description?: string;
  /** Make the description's Qortal and web links live. */
  linkDescription?: boolean;
  /** Let a long description open in full (video descriptions). */
  expandable?: boolean;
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
        <EmbedDescription
          description={description}
          linkDescription={linkDescription}
          expandable={expandable}
        />
      ) : null}
    </>
  );
}
