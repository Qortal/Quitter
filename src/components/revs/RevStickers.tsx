import { useContext, useEffect, type ReactNode } from 'react';
import { styled } from '@mui/system';
import LinkIcon from '@mui/icons-material/Link';
import { GifImage } from '../GifImage';
import { QortalAvatar } from '../QortalAvatar';
import { usePollVotes } from '../../hooks/usePollVotes';
import { useLinkPreview } from '../../hooks/useLinkPreview';
import {
  isRevPostLink,
  type RevEmojiLayer,
  type RevGifLayer,
  type RevImageLayer,
  type RevLinkLayer,
  type RevMentionLayer,
  type RevPollLayer,
} from '../../utils/revLayers';
import { REV_PHOTO_RADIUS, revPhotoSize } from '../../utils/revMedia';
import { RevPostSticker } from './RevPostCard';
import { RevStageContext } from './revStageContext';
import { Tappable, useTap } from './revStickerTap';

// Stickers are drawn on the 1080 × 1920 stage, so sizes are stage pixels.
// They look the same for everyone, whatever Torq theme the viewer uses.
const LOOKS = [
  { background: '#ffffff', color: '#111111', soft: 'rgba(0, 0, 0, 0.07)' },
  {
    background: 'rgba(17, 17, 17, 0.82)',
    color: '#ffffff',
    soft: 'rgba(255, 255, 255, 0.14)',
  },
  { background: '#5eb049', color: '#ffffff', soft: 'rgba(255, 255, 255, 0.2)' },
];

function look(variant: number) {
  return LOOKS[variant] ?? LOOKS[0];
}

const Pill = styled(Tappable)({
  display: 'inline-flex',
  alignItems: 'center',
  gap: 22,
  maxWidth: 940,
  padding: '16px 40px 16px 16px',
  borderRadius: 999,
  fontSize: 52,
  fontWeight: 800,
  letterSpacing: '-0.01em',
  whiteSpace: 'nowrap',
  boxShadow: '0 10px 30px rgba(0, 0, 0, 0.28)',
  '& > span': { overflow: 'hidden', textOverflow: 'ellipsis' },
});

export function RevMentionSticker({ layer }: { layer: RevMentionLayer }) {
  const { onMention } = useContext(RevStageContext);
  const colours = look(layer.variant);
  const tap = useTap(onMention ? () => onMention(layer.name) : undefined);
  return (
    <Pill
      {...tap}
      aria-label={tap.role ? `Open ${layer.name}'s profile` : undefined}
      style={{ background: colours.background, color: colours.color }}
    >
      <QortalAvatar
        name={layer.name}
        alt=""
        aria-hidden
        revRing={false}
        sx={{ width: 76, height: 76, fontSize: 34 }}
      >
        {layer.name[0]?.toUpperCase()}
      </QortalAvatar>
      <span>@{layer.name}</span>
    </Pill>
  );
}

const Card = styled(Tappable)({
  display: 'flex',
  alignItems: 'center',
  gap: 26,
  width: 'max-content',
  maxWidth: 760,
  padding: 20,
  paddingRight: 40,
  borderRadius: 40,
  boxShadow: '0 10px 30px rgba(0, 0, 0, 0.28)',
});

const CardImage = styled('div')({
  flexShrink: 0,
  width: 120,
  height: 120,
  borderRadius: 26,
  overflow: 'hidden',
  display: 'flex',
  alignItems: 'center',
  justifyContent: 'center',
  '& img': { width: '100%', height: '100%', objectFit: 'cover' },
  '& svg': { fontSize: 64 },
});

const CardText = styled('div')({
  minWidth: 0,
  display: 'flex',
  flexDirection: 'column',
  gap: 6,
});

const Kind = styled('span')({
  fontSize: 30,
  fontWeight: 800,
  letterSpacing: '0.04em',
  textTransform: 'uppercase',
  opacity: 0.7,
});

const CardTitle = styled('span')({
  fontSize: 46,
  fontWeight: 750,
  lineHeight: 1.15,
  display: '-webkit-box',
  WebkitLineClamp: 2,
  WebkitBoxOrient: 'vertical',
  overflow: 'hidden',
  overflowWrap: 'anywhere',
});

/** A Torq post link gets a post card; any other link, a small card. */
export function RevLinkSticker({ layer }: { layer: RevLinkLayer }) {
  return isRevPostLink(layer.url) ? (
    <RevPostSticker layer={layer} />
  ) : (
    <RevLinkCard layer={layer} />
  );
}

function RevLinkCard({ layer }: { layer: RevLinkLayer }) {
  const { onLink, lite } = useContext(RevStageContext);
  const preview = useLinkPreview(layer.url, !lite);
  const colours = look(layer.variant);
  const tap = useTap(onLink ? () => onLink(layer.url) : undefined);
  return (
    <Card
      {...tap}
      aria-label={tap.role ? `Open ${preview.title}` : undefined}
      style={{ background: colours.background, color: colours.color }}
    >
      <CardImage style={{ background: colours.soft }}>
        {preview.image ? (
          <img src={preview.image} alt="" draggable={false} />
        ) : (
          <LinkIcon />
        )}
      </CardImage>
      <CardText>
        <Kind>{preview.kind}</Kind>
        <CardTitle>{preview.title}</CardTitle>
      </CardText>
    </Card>
  );
}

const Emoji = styled('span')({
  display: 'block',
  fontSize: 220,
  lineHeight: 1,
  fontFamily:
    "'Apple Color Emoji', 'Segoe UI Emoji', 'Noto Color Emoji', sans-serif",
  filter: 'drop-shadow(0 8px 18px rgba(0, 0, 0, 0.25))',
});

export function RevEmojiSticker({ layer }: { layer: RevEmojiLayer }) {
  return <Emoji>{layer.emoji}</Emoji>;
}

const GifBox = styled('div')({
  width: 460,
  borderRadius: 28,
  overflow: 'hidden',
  boxShadow: '0 10px 30px rgba(0, 0, 0, 0.28)',
});

export function RevGifSticker({ layer }: { layer: RevGifLayer }) {
  return (
    <GifBox>
      <GifImage gif={layer.gif} natural eager spinnerSize={60} />
    </GifBox>
  );
}

// A soft tile shows where the photo goes until its picture is drawn.
const PhotoFrame = styled('div')({
  borderRadius: REV_PHOTO_RADIUS,
  overflow: 'hidden',
  backgroundColor: 'rgba(255, 255, 255, 0.08)',
  boxShadow: '0 10px 30px rgba(0, 0, 0, 0.28)',
  '& img': {
    display: 'block',
    width: '100%',
    height: '100%',
    objectFit: 'cover',
  },
});

/** A photo stuck on the Rev, in its own shape with rounded corners. */
export function RevPhotoSticker({
  layer,
  src,
}: {
  layer: RevImageLayer;
  src?: string | null;
}) {
  const size = revPhotoSize(layer);
  return (
    <PhotoFrame
      data-rev-photo=""
      style={{ width: size.width, height: size.height }}
    >
      {src && <img src={src} alt="" draggable={false} />}
    </PhotoFrame>
  );
}

const PollCard = styled('div')({
  width: 760,
  padding: 40,
  borderRadius: 48,
  display: 'flex',
  flexDirection: 'column',
  gap: 22,
  boxShadow: '0 12px 36px rgba(0, 0, 0, 0.3)',
});

const Question = styled('div')({
  fontSize: 54,
  fontWeight: 800,
  lineHeight: 1.2,
  textAlign: 'center',
  overflowWrap: 'anywhere',
  marginBottom: 6,
});

const Choice = styled(Tappable)({
  position: 'relative',
  overflow: 'hidden',
  display: 'flex',
  alignItems: 'center',
  justifyContent: 'space-between',
  gap: 20,
  minHeight: 112,
  padding: '18px 40px',
  boxSizing: 'border-box',
  // Half the one-line height: a pill on one line, rounded when it wraps.
  borderRadius: 56,
  fontSize: 46,
  fontWeight: 750,
  lineHeight: 1.2,
  '&[data-mine="true"]': { boxShadow: 'inset 0 0 0 5px currentColor' },
});

const ChoiceFill = styled('span')({
  position: 'absolute',
  inset: 0,
  transformOrigin: 'left center',
  transition: 'transform 0.4s ease',
  pointerEvents: 'none',
});

// A long choice wraps instead of being cut off.
const ChoiceText = styled('span')({
  position: 'relative',
  minWidth: 0,
  overflowWrap: 'anywhere',
});

const ChoiceShare = styled('span')({
  position: 'relative',
  flexShrink: 0,
  whiteSpace: 'nowrap',
});

function PollFrame({
  layer,
  children,
}: {
  layer: RevPollLayer;
  children: ReactNode;
}) {
  const colours = look(layer.variant);
  return (
    <PollCard style={{ background: colours.background, color: colours.color }}>
      {layer.question && <Question>{layer.question}</Question>}
      {children}
    </PollCard>
  );
}

function StaticPoll({ layer }: { layer: RevPollLayer }) {
  const colours = look(layer.variant);
  return (
    <PollFrame layer={layer}>
      {layer.options.map((option) => (
        <Choice key={option.id} style={{ background: colours.soft }}>
          <ChoiceText>{option.text}</ChoiceText>
        </Choice>
      ))}
    </PollFrame>
  );
}

/** In the viewer: tap a choice to vote, then see how everyone voted. */
function LivePoll({
  layer,
  revIdentifier,
  own,
}: {
  layer: RevPollLayer;
  revIdentifier: string;
  own: boolean;
}) {
  const { counts, total, myOptionId, vote, isVoting } =
    usePollVotes(revIdentifier);
  const { onBusy } = useContext(RevStageContext);
  const colours = look(layer.variant);
  const showResults = Boolean(myOptionId) || own;

  // The Rev holds still while Hub asks to approve the vote.
  useEffect(() => {
    if (!isVoting || !onBusy) return;
    onBusy(true);
    return () => onBusy(false);
  }, [isVoting, onBusy]);

  return (
    <PollFrame layer={layer}>
      {layer.options.map((option) => {
        const share = total > 0 ? (counts[option.id] || 0) / total : 0;
        return (
          <Choice
            key={option.id}
            data-rev-action=""
            data-mine={myOptionId === option.id ? 'true' : undefined}
            role="button"
            tabIndex={0}
            aria-label={`Vote ${option.text}`}
            aria-disabled={isVoting || Boolean(myOptionId)}
            onClick={(event) => {
              event.stopPropagation();
              if (!myOptionId && !isVoting) void vote(option.id);
            }}
            style={{ background: colours.soft }}
          >
            {showResults && (
              <ChoiceFill
                style={{
                  background: colours.soft,
                  transform: `scaleX(${share})`,
                }}
              />
            )}
            <ChoiceText>{option.text}</ChoiceText>
            {showResults && (
              <ChoiceShare>{Math.round(share * 100)}%</ChoiceShare>
            )}
          </Choice>
        );
      })}
    </PollFrame>
  );
}

export function RevPollSticker({ layer }: { layer: RevPollLayer }) {
  const { interactive, revIdentifier, own } = useContext(RevStageContext);
  if (interactive && revIdentifier) {
    return (
      <LivePoll
        layer={layer}
        revIdentifier={revIdentifier}
        own={Boolean(own)}
      />
    );
  }
  return <StaticPoll layer={layer} />;
}
