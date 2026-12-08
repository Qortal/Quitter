import { useContext, type ReactNode } from 'react';
import { keyframes, styled } from '@mui/system';
import LockOutlinedIcon from '@mui/icons-material/LockOutlined';
import torqMark from '../../assets/images/torq-mark.webp';
import { QortalAvatar } from '../QortalAvatar';
import { useRevPostCard } from '../../hooks/useRevPostCard';
import { formatNotificationTimestamp } from '../../utils/notifications';
import { parseTorqPostLink } from '../../utils/quitterCompat';
import type { RevLinkLayer, RevPostSnapshot } from '../../utils/revLayers';
import { revPostReplyId } from '../../utils/revPostCard';
import { RevStageContext } from './revStageContext';
import { Tappable, useTap, type RevTapProps } from './revStickerTap';

// Post cards are drawn on the 1080 × 1920 stage, so sizes are stage pixels.
// Their colours are fixed: a Rev looks the same in every Torq theme.

const SERIF =
  "Georgia, 'Iowan Old Style', 'Palatino Linotype', 'Book Antiqua', 'Times New Roman', serif";
const GOLD = 'linear-gradient(180deg, #f7e48a 0%, #d8ad3f 55%, #b8860b 100%)';
const GOLD_ACROSS = 'linear-gradient(90deg, #f7e48a, #d8ad3f 55%, #b8860b)';
const MONTHS = 'Jan Feb Mar Apr May Jun Jul Aug Sep Oct Nov Dec'.split(' ');

/** Spelled the same for everyone, like a postmark: "7 Oct 2026". */
function postDate(at: number): { day: string; year: string } {
  const date = new Date(at);
  return {
    day: `${date.getDate()} ${MONTHS[date.getMonth()]}`,
    year: String(date.getFullYear()),
  };
}

interface CardContent {
  /** Unknown for a reply link until its reply loads. */
  author: string | null;
  reply: boolean;
  state: 'loading' | 'locked' | 'ready';
  /** The words, or what stands in for them; nothing beside a lone picture. */
  message: ReactNode;
  /** Stands in for the words on a card that shows no picture. */
  fallback: ReactNode;
  image?: string;
  at?: number;
}

const pulse = keyframes({
  '0%, 100%': { opacity: 0.14 },
  '50%': { opacity: 0.3 },
});

const Shimmer = styled('span')({
  display: 'block',
  width: '100%',
  animation: `${pulse} 1.4s ease-in-out infinite`,
  '& > span': {
    display: 'block',
    height: '0.62em',
    margin: '0.34em 0',
    borderRadius: 999,
    backgroundColor: 'currentColor',
  },
  '@media (prefers-reduced-motion: reduce)': {
    animation: 'none',
    opacity: 0.2,
  },
});

const Locked = styled('span')({
  display: 'inline-flex',
  alignItems: 'center',
  gap: '0.3em',
  fontStyle: 'normal',
  opacity: 0.75,
  '& svg': { fontSize: '1em' },
});

const Muted = styled('span')({ opacity: 0.6 });

function cardContent(
  link: { name: string; identifier: string; focusId?: string },
  post: RevPostSnapshot | null,
  loading: boolean
): CardContent {
  const replyId = revPostReplyId(link);
  const reply = Boolean(post?.reply || replyId);
  const fallback = (
    <Muted>
      {reply ? `A reply in ${link.name}'s thread` : `A post by ${link.name}`}
    </Muted>
  );
  let state: CardContent['state'] = 'ready';
  let message: ReactNode = null;
  if (loading) {
    state = 'loading';
    message = (
      <Shimmer role="status" aria-label="Loading post">
        <span />
        <span style={{ width: '86%' }} />
        <span style={{ width: '54%' }} />
      </Shimmer>
    );
  } else if (post?.locked) {
    state = 'locked';
    message = (
      <Locked>
        <LockOutlinedIcon />
        Subscribers only
      </Locked>
    );
  } else if (post?.text) {
    message = post.text;
  } else if (!post?.image) {
    message = fallback;
  }
  return {
    // A reply link names the post it answers, not who wrote the reply.
    author: post?.name ?? (replyId ? null : link.name),
    reply,
    state,
    message,
    fallback,
    image: post?.image,
    at: post?.at,
  };
}

const MarkFace = styled('img')({
  flexShrink: 0,
  boxSizing: 'border-box',
  padding: '14%',
  borderRadius: '50%',
  objectFit: 'contain',
  backgroundColor: '#0b2233',
});

/** The author's avatar, or Torq's mark while the author is unknown. */
function Face({
  name,
  size,
  ring,
}: {
  name: string | null;
  size: number;
  ring?: string;
}) {
  const box = { width: size, height: size };
  const halo = ring ? { boxShadow: `0 0 0 ${size * 0.05}px ${ring}` } : {};
  if (!name) {
    return <MarkFace src={torqMark} alt="" style={{ ...box, ...halo }} />;
  }
  return (
    <QortalAvatar
      name={name}
      alt=""
      aria-hidden
      revRing={false}
      sx={{ ...box, ...halo, flexShrink: 0, fontSize: size * 0.42 }}
    >
      {name[0]?.toUpperCase()}
    </QortalAvatar>
  );
}

const Clamp = styled('div')({
  display: '-webkit-box',
  WebkitBoxOrient: 'vertical',
  overflow: 'hidden',
  whiteSpace: 'pre-line',
  overflowWrap: 'anywhere',
});

const OneLine = styled('div')({
  overflow: 'hidden',
  textOverflow: 'ellipsis',
  whiteSpace: 'nowrap',
});

interface StyleProps {
  content: CardContent;
  root: RevTapProps & { 'aria-label'?: string; 'data-post-card': string };
}

/* 0: a postcard, stamped and postmarked, with a photo clipped on. */

const Postcard = styled(Tappable)({
  position: 'relative',
  boxSizing: 'border-box',
  width: 820,
  padding: '40px 44px 44px',
  borderRadius: 22,
  color: '#3a2c1d',
  background: [
    'radial-gradient(120% 90% at 8% 0%, rgba(255, 255, 255, 0.6), transparent 55%)',
    'radial-gradient(90% 70% at 100% 100%, rgba(170, 125, 60, 0.18), transparent 60%)',
    'repeating-linear-gradient(90deg, rgba(120, 90, 40, 0.03) 0 2px, transparent 2px 7px)',
    'repeating-linear-gradient(0deg, rgba(120, 90, 40, 0.025) 0 1px, transparent 1px 5px)',
    'linear-gradient(160deg, #fbf4e3, #efe1c3)',
  ].join(', '),
  boxShadow:
    '0 18px 46px rgba(0, 0, 0, 0.38), inset 0 0 0 2px rgba(255, 255, 255, 0.45), inset 0 0 70px rgba(150, 110, 50, 0.14)',
});

const PostcardHead = styled('div')({
  display: 'flex',
  alignItems: 'center',
  gap: 22,
  minHeight: 156,
  // Clear of the stamp and its postmark.
  paddingRight: 270,
  '& > div': { minWidth: 0 },
});

const PostcardName = styled(OneLine)({
  fontSize: 44,
  fontWeight: 800,
  lineHeight: 1.2,
  color: '#2b2015',
});

const Kind = styled('div')({
  marginTop: 6,
  fontSize: 24,
  fontWeight: 800,
  letterSpacing: '0.16em',
  textTransform: 'uppercase',
  opacity: 0.6,
});

// Holes punched along every edge at a 12px pitch (the stamp's sides are
// multiples of it); the face covers the ones inside.
const Stamp = styled('div')({
  position: 'absolute',
  top: 30,
  right: 36,
  width: 132,
  height: 156,
  background:
    'radial-gradient(circle, transparent 5px, #fffdf7 5.5px) -6px -6px / 12px 12px',
  filter: 'drop-shadow(0 3px 5px rgba(60, 40, 20, 0.3))',
  transform: 'rotate(3deg)',
});

const StampFace = styled('div')({
  position: 'absolute',
  inset: 9,
  display: 'flex',
  flexDirection: 'column',
  alignItems: 'center',
  justifyContent: 'center',
  gap: 6,
  background: 'linear-gradient(160deg, #123d5c, #0a2336)',
  boxShadow: 'inset 0 0 0 3px rgba(255, 255, 255, 0.18)',
  color: '#bfeeff',
  fontSize: 17,
  fontWeight: 800,
  letterSpacing: '0.24em',
  '& img': { width: 68, height: 68 },
});

const Postmark = styled('div')({
  position: 'absolute',
  top: 58,
  right: 116,
  width: 164,
  height: 164,
  boxSizing: 'border-box',
  borderRadius: '50%',
  border: '4px solid rgba(70, 50, 30, 0.55)',
  display: 'flex',
  flexDirection: 'column',
  alignItems: 'center',
  justifyContent: 'center',
  color: 'rgba(70, 50, 30, 0.62)',
  fontWeight: 800,
  lineHeight: 1.15,
  textTransform: 'uppercase',
  transform: 'rotate(-14deg)',
  '&::after': {
    content: '""',
    position: 'absolute',
    inset: 10,
    borderRadius: '50%',
    border: '2px solid rgba(70, 50, 30, 0.4)',
  },
  '& > span': { fontSize: 20, letterSpacing: '0.22em' },
  '& > strong': { fontSize: 32 },
});

const PostcardBody = styled('div')({
  display: 'flex',
  alignItems: 'flex-start',
  gap: 40,
  marginTop: 26,
});

const Snapshot = styled('div')({
  flexShrink: 0,
  width: 300,
  height: 360,
  padding: 12,
  boxSizing: 'border-box',
  backgroundColor: '#ffffff',
  borderRadius: 8,
  boxShadow: '0 12px 26px rgba(60, 40, 20, 0.32)',
  transform: 'rotate(-3deg)',
  '& img': {
    display: 'block',
    width: '100%',
    height: '100%',
    objectFit: 'cover',
    borderRadius: 4,
  },
});

const LINE = 58;

// Ruled like the back of a postcard, one rule under each line of text.
const Handwriting = styled(Clamp)({
  flex: 1,
  minWidth: 0,
  fontFamily: SERIF,
  fontStyle: 'italic',
  fontSize: 40,
  lineHeight: `${LINE}px`,
  backgroundImage: `repeating-linear-gradient(180deg, transparent 0 ${LINE - 4}px, rgba(70, 50, 30, 0.22) ${LINE - 4}px ${LINE - 2}px, transparent ${LINE - 2}px ${LINE}px)`,
});

function PostcardStyle({ content, root }: StyleProps) {
  const date = content.at ? postDate(content.at) : null;
  const lines = content.image ? 6 : 7;
  return (
    <Postcard {...root}>
      <PostcardHead>
        <Face name={content.author} size={92} />
        <div>
          <PostcardName>{content.author ?? 'Torq'}</PostcardName>
          <Kind>{content.reply ? 'Torq reply' : 'Torq post'}</Kind>
        </div>
      </PostcardHead>
      <Stamp aria-hidden>
        <StampFace>
          <img src={torqMark} alt="" draggable={false} />
          TORQ
        </StampFace>
      </Stamp>
      <Postmark aria-hidden>
        <span>Torq</span>
        <strong>{date ? date.day : content.reply ? 'Reply' : 'Post'}</strong>
        <span>{date ? date.year : 'Qortal'}</span>
      </Postmark>
      <PostcardBody>
        {content.image && (
          <Snapshot>
            <img src={content.image} alt="" draggable={false} />
          </Snapshot>
        )}
        <Handwriting
          style={{
            WebkitLineClamp: lines,
            minHeight: content.image ? LINE * lines : LINE * 3,
          }}
        >
          {content.message}
        </Handwriting>
      </PostcardBody>
    </Postcard>
  );
}

/* 1: dark frosted glass, laid out like a post in Torq. */

const Glass = styled(Tappable)({
  position: 'relative',
  boxSizing: 'border-box',
  width: 780,
  padding: 40,
  borderRadius: 48,
  color: '#ffffff',
  background:
    'linear-gradient(160deg, rgba(44, 48, 60, 0.74), rgba(14, 16, 22, 0.84))',
  backdropFilter: 'blur(28px) saturate(1.4)',
  WebkitBackdropFilter: 'blur(28px) saturate(1.4)',
  border: '2px solid rgba(255, 255, 255, 0.14)',
  boxShadow:
    '0 20px 50px rgba(0, 0, 0, 0.45), inset 0 2px 0 rgba(255, 255, 255, 0.1)',
});

const GlassHead = styled('div')({
  display: 'flex',
  alignItems: 'center',
  gap: 24,
  '& > img:last-child': { width: 60, height: 60, flexShrink: 0 },
});

// Its own box: the avatar is a div too, and must keep its size.
const GlassWho = styled('div')({ flex: 1, minWidth: 0 });

const GlassName = styled(OneLine)({
  fontSize: 42,
  fontWeight: 800,
  lineHeight: 1.2,
});

const GlassMeta = styled(OneLine)({
  marginTop: 4,
  fontSize: 32,
  color: 'rgba(255, 255, 255, 0.6)',
});

const GlassText = styled(Clamp)({
  marginTop: 28,
  fontSize: 40,
  lineHeight: 1.38,
  WebkitLineClamp: 4,
});

const GlassPicture = styled('div')({
  marginTop: 28,
  height: 420,
  borderRadius: 30,
  overflow: 'hidden',
  backgroundColor: 'rgba(255, 255, 255, 0.06)',
  '& img': {
    display: 'block',
    width: '100%',
    height: '100%',
    objectFit: 'cover',
  },
});

function GlassStyle({ content, root }: StyleProps) {
  const meta = [
    content.author && `@${content.author}`,
    content.at && formatNotificationTimestamp(content.at),
    content.reply && 'reply',
  ].filter(Boolean);
  return (
    <Glass {...root}>
      <GlassHead>
        <Face name={content.author} size={96} />
        <GlassWho>
          <GlassName>{content.author ?? 'Torq'}</GlassName>
          <GlassMeta>{meta.join(' · ')}</GlassMeta>
        </GlassWho>
        <img src={torqMark} alt="" draggable={false} />
      </GlassHead>
      {content.message && <GlassText>{content.message}</GlassText>}
      {content.image && (
        <GlassPicture>
          <img src={content.image} alt="" draggable={false} />
        </GlassPicture>
      )}
    </Glass>
  );
}

/* 2: a polaroid taped on, the picture big and the words written under it. */

const Polaroid = styled(Tappable)({
  position: 'relative',
  boxSizing: 'border-box',
  width: 700,
  padding: '32px 32px 40px',
  borderRadius: 8,
  backgroundColor: '#fdfcf7',
  color: '#262626',
  boxShadow: '0 22px 50px rgba(0, 0, 0, 0.4), 0 2px 6px rgba(0, 0, 0, 0.18)',
});

const Tape = styled('div')({
  position: 'absolute',
  top: -28,
  left: '50%',
  width: 210,
  height: 62,
  transform: 'translateX(-50%) rotate(-4deg)',
  backgroundColor: 'rgba(255, 248, 220, 0.6)',
  boxShadow: '0 2px 6px rgba(0, 0, 0, 0.12)',
});

const PolaroidPhoto = styled('div')({
  height: 636,
  overflow: 'hidden',
  backgroundColor: '#161616',
  '& img': {
    display: 'block',
    width: '100%',
    height: '100%',
    objectFit: 'cover',
  },
});

const PolaroidBlank = styled('div')({
  height: 380,
  display: 'flex',
  alignItems: 'center',
  justifyContent: 'center',
  background: 'linear-gradient(135deg, #ffd6a5 0%, #fdb3a7 45%, #c9b6ff 100%)',
  color: 'rgba(255, 255, 255, 0.92)',
  '& svg': { fontSize: 150 },
});

// The mark's ink sits high in its line, so the line is cut short.
const BigQuote = styled('span')({
  height: '0.5em',
  fontFamily: SERIF,
  fontSize: 320,
  lineHeight: 1,
  textShadow: '0 6px 20px rgba(0, 0, 0, 0.12)',
});

const PolaroidCaption = styled(Clamp)({
  marginTop: 30,
  fontFamily: SERIF,
  fontStyle: 'italic',
  fontSize: 42,
  lineHeight: 1.3,
  textAlign: 'center',
  WebkitLineClamp: 3,
});

const PolaroidBy = styled('div')({
  marginTop: 22,
  display: 'flex',
  alignItems: 'center',
  justifyContent: 'center',
  gap: 16,
  fontSize: 30,
  fontWeight: 700,
  color: '#555555',
  '& > span': {
    overflow: 'hidden',
    textOverflow: 'ellipsis',
    whiteSpace: 'nowrap',
  },
});

const PolaroidDate = styled('span')({
  flexShrink: 0,
  fontWeight: 500,
  color: '#8a8a8a',
});

function PolaroidStyle({ content, root }: StyleProps) {
  const date = content.at ? postDate(content.at) : null;
  return (
    <Polaroid {...root}>
      <Tape aria-hidden />
      {content.image ? (
        <PolaroidPhoto>
          <img src={content.image} alt="" draggable={false} />
        </PolaroidPhoto>
      ) : (
        <PolaroidBlank aria-hidden>
          {content.state === 'locked' && <LockOutlinedIcon />}
          {content.state === 'ready' && <BigQuote>“</BigQuote>}
        </PolaroidBlank>
      )}
      {content.message && <PolaroidCaption>{content.message}</PolaroidCaption>}
      <PolaroidBy>
        <Face name={content.author} size={54} />
        <span>
          {content.author
            ? `@${content.author}`
            : content.reply
              ? 'Torq reply'
              : 'Torq post'}
        </span>
        {date && <PolaroidDate>· {`${date.day} ${date.year}`}</PolaroidDate>}
      </PolaroidBy>
    </Polaroid>
  );
}

/* 3: the words alone, set large between gold quote marks. */

const QuoteCard = styled(Tappable)({
  position: 'relative',
  boxSizing: 'border-box',
  width: 800,
  padding: '48px 64px 52px',
  borderRadius: 44,
  color: '#fbf6ea',
  background:
    'radial-gradient(110% 80% at 0% 0%, rgba(212, 175, 55, 0.2), transparent 55%), linear-gradient(155deg, #26222f, #141218)',
  border: '2px solid rgba(212, 175, 55, 0.38)',
  boxShadow: '0 20px 50px rgba(0, 0, 0, 0.45)',
});

// The marks' ink sits high in their lines, so the lines are cut short.
const GoldMark = styled('div')({
  height: '0.45em',
  fontFamily: SERIF,
  fontWeight: 700,
  fontSize: 220,
  lineHeight: 1,
  backgroundImage: GOLD,
  WebkitBackgroundClip: 'text',
  backgroundClip: 'text',
  color: 'transparent',
});

const QuoteText = styled(Clamp)({
  marginTop: 8,
  fontFamily: SERIF,
  fontSize: 54,
  fontWeight: 500,
  lineHeight: 1.3,
  WebkitLineClamp: 6,
});

const GoldRule = styled('div')({
  width: 120,
  height: 4,
  margin: '20px 0 28px',
  borderRadius: 2,
  backgroundImage: GOLD_ACROSS,
});

const QuoteBy = styled('div')({
  display: 'flex',
  alignItems: 'center',
  gap: 22,
  '& > div': { minWidth: 0 },
});

const QuoteName = styled(OneLine)({
  fontSize: 38,
  fontWeight: 750,
});

const QuoteMeta = styled(OneLine)({
  marginTop: 4,
  fontSize: 26,
  color: 'rgba(251, 246, 234, 0.6)',
});

function QuoteStyle({ content, root }: StyleProps) {
  const date = content.at ? postDate(content.at) : null;
  return (
    <QuoteCard {...root}>
      <GoldMark aria-hidden>“</GoldMark>
      <QuoteText>{content.message ?? content.fallback}</QuoteText>
      <GoldMark aria-hidden style={{ textAlign: 'right' }}>
        ”
      </GoldMark>
      <GoldRule />
      <QuoteBy>
        <Face name={content.author} size={80} ring="#d4a937" />
        <div>
          <QuoteName>{content.author ?? 'Torq'}</QuoteName>
          <QuoteMeta>
            {[
              content.reply ? 'Torq reply' : 'Torq post',
              date && `${date.day} ${date.year}`,
            ]
              .filter(Boolean)
              .join(' · ')}
          </QuoteMeta>
        </div>
      </QuoteBy>
    </QuoteCard>
  );
}

const STYLES = [
  { name: 'postcard', Card: PostcardStyle },
  { name: 'glass', Card: GlassStyle },
  { name: 'polaroid', Card: PolaroidStyle },
  { name: 'quote', Card: QuoteStyle },
];

/**
 * A Torq post or reply as a card on a Rev, in one of four looks. Without a
 * snapshot it shows what the link says: who posted, and that it's on Torq.
 */
export function RevPostCard({
  variant,
  link,
  post,
  loading = false,
  tap = {},
}: {
  variant: number;
  link: { name: string; identifier: string; focusId?: string };
  post: RevPostSnapshot | null;
  loading?: boolean;
  tap?: RevTapProps;
}) {
  const content = cardContent(link, post, loading);
  const { name, Card } = STYLES[variant] ?? STYLES[0];
  const what = content.reply ? 'reply' : 'post';
  return (
    <Card
      content={content}
      root={{
        ...tap,
        'data-post-card': name,
        'aria-label': tap.role
          ? content.author
            ? `Open ${what} by ${content.author}`
            : `Open Torq ${what}`
          : undefined,
      }}
    />
  );
}

/** A Torq post link on the stage; in the viewer, a tap opens the post. */
export function RevPostSticker({ layer }: { layer: RevLinkLayer }) {
  const { onLink, lite } = useContext(RevStageContext);
  const { post, loading } = useRevPostCard(layer.url, layer.post, !lite);
  const tap = useTap(onLink ? () => onLink(layer.url) : undefined);
  const link = parseTorqPostLink(layer.url);
  if (!link) return null;
  return (
    <RevPostCard
      variant={layer.variant}
      link={link}
      post={post}
      loading={loading}
      tap={tap}
    />
  );
}
