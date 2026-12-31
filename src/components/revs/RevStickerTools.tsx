import { useEffect, useRef, useState, type ReactNode } from 'react';
import { ButtonBase, CircularProgress, IconButton } from '@mui/material';
import { keyframes, styled } from '@mui/system';
import AddPhotoAlternateOutlinedIcon from '@mui/icons-material/AddPhotoAlternateOutlined';
import AddReactionOutlinedIcon from '@mui/icons-material/AddReactionOutlined';
import AlternateEmailIcon from '@mui/icons-material/AlternateEmail';
import CloseIcon from '@mui/icons-material/Close';
import DeleteOutlineIcon from '@mui/icons-material/DeleteOutline';
import FlipToBackOutlinedIcon from '@mui/icons-material/FlipToBackOutlined';
import FlipToFrontOutlinedIcon from '@mui/icons-material/FlipToFrontOutlined';
import LayersOutlinedIcon from '@mui/icons-material/LayersOutlined';
import FavoriteIcon from '@mui/icons-material/Favorite';
import EmojiEmotionsOutlinedIcon from '@mui/icons-material/EmojiEmotionsOutlined';
import GifBoxOutlinedIcon from '@mui/icons-material/GifBoxOutlined';
import LinkIcon from '@mui/icons-material/Link';
import PollOutlinedIcon from '@mui/icons-material/PollOutlined';
import torqMark from '../../assets/images/torq-mark.webp';
import { QortalAvatar } from '../QortalAvatar';
import { useFollowedNamesDB } from '../../hooks/useFollowingListDB';
import { useLinkPreview } from '../../hooks/useLinkPreview';
import { useMentionSearch } from '../../hooks/useMentionSearch';
import { suggestionForEnter } from '../../utils/mentionSearch';
import { useRevPostCard } from '../../hooks/useRevPostCard';
import { parseTorqPostLink } from '../../utils/quitterCompat';
import {
  REV_POLL_MAX_OPTIONS,
  REV_POLL_MIN_OPTIONS,
  REV_POLL_OPTION_CHARS,
  REV_POLL_QUESTION_CHARS,
  cleanRevLink,
  isRevMentionName,
  isRevPostLink,
  REV_POST_CARD_DEFAULT_VARIANT,
  type RevPollOption,
  type RevPostSnapshot,
} from '../../utils/revLayers';
import { REV_EASE_OUT } from '../../utils/revMotion';
import { loadRevPostCard, revPostReplyId } from '../../utils/revPostCard';
import { RevPostCard } from './RevPostCard';

export type RevStickerKind =
  | 'mention'
  | 'link'
  | 'poll'
  | 'gif'
  | 'emoji'
  | 'photo';

const fadeIn = keyframes({
  from: { opacity: 0 },
  to: { opacity: 1 },
});

const riseIn = keyframes({
  from: { opacity: 0, transform: 'translateY(16px)' },
  to: { opacity: 1, transform: 'none' },
});

const tileIn = keyframes({
  from: { opacity: 0, transform: 'translateY(8px)' },
  to: { opacity: 1, transform: 'none' },
});

// Buttons shrink a little under the finger.
const pressable = {
  transition: 'scale 0.14s ease',
  '&:active': { scale: '0.92' },
  '@media (prefers-reduced-motion: reduce)': {
    transition: 'none',
    '&:active': { scale: 'none' },
  },
};

// The shade fades in while the header and the picker rise into place.
const Shade = styled('div')({
  position: 'absolute',
  inset: 0,
  zIndex: 6,
  display: 'flex',
  flexDirection: 'column',
  backgroundColor: 'rgba(0, 0, 0, 0.72)',
  backdropFilter: 'blur(6px)',
  color: '#fff',
  animation: `${fadeIn} 0.22s ${REV_EASE_OUT}`,
  '& > *': { animation: `${riseIn} 0.22s ${REV_EASE_OUT}` },
  '@media (prefers-reduced-motion: reduce)': {
    animation: 'none',
    '& > *': { animation: 'none' },
  },
});

const Header = styled('div')({
  display: 'flex',
  alignItems: 'center',
  gap: 8,
  padding: 'max(10px, env(safe-area-inset-top)) 12px 10px',
  '& .MuiIconButton-root': {
    color: '#fff',
    ...pressable,
    transition: 'background-color 150ms ease, scale 0.14s ease',
  },
});

const Title = styled('span')({
  fontSize: 17,
  fontWeight: 750,
});

const Action = styled(ButtonBase)({
  marginLeft: 'auto',
  padding: '8px 18px',
  borderRadius: 999,
  fontSize: 15,
  fontWeight: 750,
  color: '#111',
  backgroundColor: '#fff',
  ...pressable,
  transition: 'opacity 0.2s ease, scale 0.14s ease',
  '&.Mui-disabled': { opacity: 0.4 },
});

const Field = styled('input')({
  width: '100%',
  padding: '12px 16px',
  borderRadius: 14,
  border: '1px solid rgba(255, 255, 255, 0.25)',
  backgroundColor: 'rgba(255, 255, 255, 0.08)',
  color: '#fff',
  fontSize: 16,
  outline: 'none',
  '&::placeholder': { color: 'rgba(255, 255, 255, 0.55)' },
  '&:focus': { borderColor: 'rgba(255, 255, 255, 0.6)' },
});

const Body = styled('div')({
  display: 'flex',
  flexDirection: 'column',
  gap: 12,
  padding: '4px 16px 16px',
  minHeight: 0,
  overflowY: 'auto',
});

function ToolShade({
  title,
  action,
  onClose,
  children,
}: {
  title: string;
  action?: ReactNode;
  onClose: () => void;
  children: ReactNode;
}) {
  return (
    <Shade
      role="dialog"
      aria-label={title}
      onPointerDown={(event) => event.stopPropagation()}
    >
      <Header>
        <IconButton aria-label="Close" data-close-x="plain" onClick={onClose}>
          <CloseIcon />
        </IconButton>
        <Title>{title}</Title>
        {action}
      </Header>
      <Body>{children}</Body>
    </Shade>
  );
}

const Sheet = styled('div')({
  position: 'absolute',
  left: 0,
  right: 0,
  bottom: 0,
  zIndex: 6,
  padding: '18px 16px max(18px, calc(env(safe-area-inset-bottom) + 12px))',
  borderRadius: '22px 22px 0 0',
  backgroundColor: '#17181d',
  boxShadow: '0 -10px 40px rgba(0, 0, 0, 0.5)',
  color: '#fff',
  animation: `${riseIn} 0.22s ${REV_EASE_OUT}`,
  '@media (prefers-reduced-motion: reduce)': { animation: 'none' },
});

const SheetBackdrop = styled('div')({
  position: 'absolute',
  inset: 0,
  zIndex: 6,
  backgroundColor: 'rgba(0, 0, 0, 0.35)',
  animation: `${fadeIn} 0.22s ${REV_EASE_OUT}`,
  '@media (prefers-reduced-motion: reduce)': { animation: 'none' },
});

const Tiles = styled('div')({
  display: 'grid',
  gridTemplateColumns: 'repeat(3, 1fr)',
  gap: 10,
});

/** Tiles rise one after another, this far apart, up to the eighth. */
const TILE_STAGGER_MS = 25;
const TILE_STAGGER_MAX = 7;

const Tile = styled(ButtonBase)({
  flexDirection: 'column',
  gap: 6,
  padding: '16px 8px',
  borderRadius: 16,
  backgroundColor: 'rgba(255, 255, 255, 0.07)',
  color: '#fff',
  fontSize: 14,
  fontWeight: 650,
  animation: `${tileIn} 0.22s ${REV_EASE_OUT} backwards`,
  '& svg': { fontSize: 30 },
  '&:hover': { backgroundColor: 'rgba(255, 255, 255, 0.13)' },
  transition: 'background-color 150ms ease, scale 0.14s ease',
  '&:active': { scale: '0.95' },
  '@media (prefers-reduced-motion: reduce)': {
    animation: 'none',
    transition: 'none',
    '&:active': { scale: 'none' },
  },
});

const STICKERS: { kind: RevStickerKind; label: string; icon: ReactNode }[] = [
  { kind: 'mention', label: 'Mention', icon: <AlternateEmailIcon /> },
  { kind: 'link', label: 'Link', icon: <LinkIcon /> },
  { kind: 'poll', label: 'Poll', icon: <PollOutlinedIcon /> },
  { kind: 'gif', label: 'GIF', icon: <GifBoxOutlinedIcon /> },
  { kind: 'emoji', label: 'Emoji', icon: <EmojiEmotionsOutlinedIcon /> },
  { kind: 'photo', label: 'Photo', icon: <AddPhotoAlternateOutlinedIcon /> },
];

/** The sticker choices: mention, Qortal link, poll, GIF, emoji, photo. */
export function RevStickerTray({
  hasPoll,
  onPick,
  onClose,
}: {
  /** A Rev holds one poll; its votes are counted under the Rev. */
  hasPoll: boolean;
  onPick: (kind: RevStickerKind) => void;
  onClose: () => void;
}) {
  return (
    <>
      <SheetBackdrop onClick={onClose} />
      <Sheet role="dialog" aria-label="Stickers">
        <Tiles>
          {STICKERS.map((sticker, index) => (
            <Tile
              key={sticker.kind}
              disabled={sticker.kind === 'poll' && hasPoll}
              onClick={() => onPick(sticker.kind)}
              style={{
                animationDelay: `${Math.min(index, TILE_STAGGER_MAX) * TILE_STAGGER_MS}ms`,
              }}
            >
              {sticker.icon}
              {sticker.label}
            </Tile>
          ))}
        </Tiles>
      </Sheet>
    </>
  );
}

const PhotoTiles = styled(Tiles)({
  gridTemplateColumns: 'repeat(2, 1fr)',
  '& [aria-pressed="true"]': {
    backgroundColor: 'rgba(255, 255, 255, 0.16)',
    boxShadow: 'inset 0 0 0 2px #fff',
  },
});

/** Where a photo layer can go. */
export type RevPhotoPlace = 'front' | 'back' | 'behind';

/**
 * A photo stuck on the Rev: bring it in front of everything, send it to the
 * back (captions and stickers then draw over it), put it behind the main
 * photo or video, or take it off.
 */
export function RevPhotoSheet({
  at,
  onPlace,
  onRemove,
  onClose,
}: {
  /** Where it is now: on top, under every other layer, or behind the media. */
  at: { front: boolean; back: boolean; behind: boolean };
  onPlace: (place: RevPhotoPlace) => void;
  onRemove: () => void;
  onClose: () => void;
}) {
  const choices: {
    place: RevPhotoPlace;
    label: string;
    icon: ReactNode;
  }[] = [
    { place: 'front', label: 'To front', icon: <FlipToFrontOutlinedIcon /> },
    { place: 'back', label: 'To back', icon: <FlipToBackOutlinedIcon /> },
    {
      place: 'behind',
      label: 'Behind main photo',
      icon: <LayersOutlinedIcon />,
    },
  ];
  return (
    <>
      <SheetBackdrop onClick={onClose} />
      <Sheet role="dialog" aria-label="Photo">
        <SheetTitle>Photo</SheetTitle>
        <SheetHint>
          Drag to move it, and pinch or use the corner to size and turn it.
        </SheetHint>
        <PhotoTiles>
          {choices.map((choice, index) => (
            <Tile
              key={choice.place}
              aria-pressed={at[choice.place]}
              onClick={() => onPlace(choice.place)}
              style={{
                animationDelay: `${index * TILE_STAGGER_MS}ms`,
              }}
            >
              {choice.icon}
              {choice.label}
            </Tile>
          ))}
          <Tile
            onClick={onRemove}
            style={{ animationDelay: `${choices.length * TILE_STAGGER_MS}ms` }}
          >
            <DeleteOutlineIcon />
            Remove
          </Tile>
        </PhotoTiles>
      </Sheet>
    </>
  );
}

/** Quick picks for a Rev's like button, after the heart. */
const REV_LIKE_EMOJI_CHOICES = [
  '🔥',
  '😂',
  '😍',
  '👏',
  '💯',
  '⭐',
  '🙌',
  '😮',
  '🥰',
  '🤩',
  '🎉',
  '👀',
  '💪',
  '🌸',
  '⚡',
];

const SheetTitle = styled('div')({
  fontSize: 17,
  fontWeight: 800,
});

const SheetHint = styled('div')({
  margin: '2px 0 14px',
  fontSize: 13.5,
  color: 'rgba(255, 255, 255, 0.66)',
});

const Choices = styled('div')({
  display: 'grid',
  gridTemplateColumns: 'repeat(auto-fill, minmax(50px, 1fr))',
  gap: 8,
});

const Choice = styled(ButtonBase)({
  aspectRatio: '1',
  borderRadius: 14,
  fontSize: 27,
  lineHeight: 1,
  color: '#fff',
  backgroundColor: 'rgba(255, 255, 255, 0.07)',
  animation: `${tileIn} 0.22s ${REV_EASE_OUT} backwards`,
  transition:
    'background-color 150ms ease, box-shadow 150ms ease, scale 0.14s ease',
  '& svg': { fontSize: 27 },
  '&:hover': { backgroundColor: 'rgba(255, 255, 255, 0.13)' },
  '&:active': { scale: '0.92' },
  '&[aria-checked="true"]': {
    backgroundColor: 'rgba(255, 255, 255, 0.16)',
    boxShadow: 'inset 0 0 0 2px #fff',
  },
  '@media (prefers-reduced-motion: reduce)': {
    animation: 'none',
    transition: 'none',
    '&:active': { scale: 'none' },
  },
});

/**
 * What a Rev's like button shows: the heart, or an emoji of the poster's
 * choosing. A like is the same either way; only the look changes.
 */
export function RevLikeEmojiPicker({
  value,
  onPick,
  onMore,
  onClose,
}: {
  /** The emoji chosen, or null for the heart. */
  value: string | null;
  onPick: (emoji: string | null) => void;
  /** Opens every emoji to choose from. */
  onMore: () => void;
  onClose: () => void;
}) {
  const choices = [
    null,
    ...REV_LIKE_EMOJI_CHOICES,
    // One picked from all of them stays on offer.
    ...(value && !REV_LIKE_EMOJI_CHOICES.includes(value) ? [value] : []),
  ];
  return (
    <>
      <SheetBackdrop onClick={onClose} />
      <Sheet role="dialog" aria-label="Like button">
        <SheetTitle>Like button</SheetTitle>
        <SheetHint>What people tap, or double-tap, to like this Rev.</SheetHint>
        <Choices role="radiogroup" aria-label="Like with">
          {choices.map((emoji, index) => (
            <Choice
              key={emoji ?? 'heart'}
              role="radio"
              aria-checked={value === emoji}
              aria-label={emoji ?? 'Heart'}
              onClick={() => onPick(emoji)}
              style={{
                animationDelay: `${Math.min(index, TILE_STAGGER_MAX) * TILE_STAGGER_MS}ms`,
              }}
            >
              {emoji ?? <FavoriteIcon sx={{ color: '#ff3b5c' }} />}
            </Choice>
          ))}
          <Choice aria-label="More emoji" onClick={onMore}>
            <AddReactionOutlinedIcon />
          </Choice>
        </Choices>
      </Sheet>
    </>
  );
}

const NameButton = styled(ButtonBase)({
  justifyContent: 'flex-start',
  gap: 12,
  padding: '8px 10px',
  borderRadius: 12,
  color: '#fff',
  fontSize: 16,
  fontWeight: 650,
  '&:hover': { backgroundColor: 'rgba(255, 255, 255, 0.08)' },
  // The one Enter takes.
  '&[data-enter-pick]': { backgroundColor: 'rgba(255, 255, 255, 0.14)' },
});

/** Find a Qortal name for a mention sticker; people you follow come first. */
export function RevMentionPicker({
  onPick,
  onClose,
}: {
  onPick: (name: string) => void;
  onClose: () => void;
}) {
  const fetchFollowed = useFollowedNamesDB();
  const [followed, setFollowed] = useState<string[]>([]);
  const { suggestions, isSearching, search } = useMentionSearch(followed);
  const [query, setQuery] = useState('');

  useEffect(() => {
    void fetchFollowed().then(setFollowed, () => setFollowed([]));
  }, [fetchFollowed]);

  const typed = query.trim().replace(/^@/, '');
  useEffect(() => {
    search(typed);
  }, [typed, followed, search]);

  const names = suggestions.slice(0, 8);
  const enterPick = suggestionForEnter(names, typed);
  // What was typed goes on as it is only when no name was found for it, such
  // as while the node can't be reached: "@esme" would tag nobody.
  const asTyped = !isSearching && !enterPick && isRevMentionName(typed);
  return (
    <ToolShade title="Mention" onClose={onClose}>
      <Field
        autoFocus
        value={query}
        placeholder="Search names"
        aria-label="Search names"
        onChange={(event) => setQuery(event.target.value)}
        onKeyDown={(event) => {
          if (event.key !== 'Enter' || event.nativeEvent.isComposing) return;
          if (enterPick) onPick(enterPick);
          else if (asTyped) onPick(typed);
        }}
      />
      {isSearching && (
        <CircularProgress
          size={22}
          sx={{ color: '#fff', alignSelf: 'center' }}
        />
      )}
      {names.map((name) => (
        <NameButton
          key={name}
          data-enter-pick={name === enterPick ? '' : undefined}
          onClick={() => onPick(name)}
        >
          <QortalAvatar
            name={name}
            alt=""
            revRing={false}
            sx={{ width: 34, height: 34 }}
          >
            {name[0]?.toUpperCase()}
          </QortalAvatar>
          @{name}
        </NameButton>
      ))}
      {asTyped && (
        <NameButton onClick={() => onPick(typed)}>
          <AlternateEmailIcon />
          Mention @{typed}
        </NameButton>
      )}
    </ToolShade>
  );
}

const Preview = styled('div')({
  display: 'flex',
  alignItems: 'center',
  gap: 12,
  padding: 12,
  borderRadius: 16,
  backgroundColor: 'rgba(255, 255, 255, 0.08)',
  '& img': {
    width: 52,
    height: 52,
    borderRadius: 12,
    objectFit: 'cover',
    flexShrink: 0,
  },
});

function LinkPreviewRow({ url }: { url: string }) {
  const preview = useLinkPreview(url);
  return (
    <Preview aria-live="polite">
      {preview.image ? <img src={preview.image} alt="" /> : <LinkIcon />}
      <span style={{ minWidth: 0 }}>
        <span style={{ display: 'block', fontSize: 12, opacity: 0.7 }}>
          {preview.kind}
        </span>
        <span style={{ display: 'block', fontWeight: 700 }}>
          {preview.title}
        </span>
      </span>
    </Preview>
  );
}

const PostPreview = styled('div')({
  display: 'flex',
  flexDirection: 'column',
  alignItems: 'center',
  gap: 14,
  padding: '12px 12px 18px',
  borderRadius: 16,
  overflow: 'hidden',
  backgroundColor: 'rgba(255, 255, 255, 0.08)',
});

const PostHint = styled('div')({
  alignSelf: 'stretch',
  display: 'flex',
  alignItems: 'center',
  gap: 8,
  fontSize: 13.5,
  color: 'rgba(255, 255, 255, 0.72)',
  '& img': { width: 22, height: 22, flexShrink: 0 },
  '& strong': { color: '#fff' },
});

// The card is drawn in stage pixels; this is about the size it has on the
// Rev in the editor.
const CardScale = styled('div')({
  zoom: 0.36,
  pointerEvents: 'none',
});

/** A Torq post link turns into a post card: here is how it will look. */
function PostLinkPreview({
  url,
  post,
  loading,
}: {
  url: string;
  post: RevPostSnapshot | null;
  loading: boolean;
}) {
  const link = parseTorqPostLink(url);
  if (!link) return null;
  const reply = Boolean(post?.reply || revPostReplyId(link));
  return (
    <PostPreview aria-live="polite">
      <PostHint>
        <img src={torqMark} alt="" />
        <span>
          <strong>{reply ? 'Torq reply' : 'Torq post'}</strong> ·{' '}
          {loading || post
            ? 'Adds as a postcard. Tap it on your Rev to change its look.'
            : "Couldn't load it right now, so the card shows who posted it."}
        </span>
      </PostHint>
      <CardScale>
        <RevPostCard
          variant={REV_POST_CARD_DEFAULT_VARIANT}
          link={link}
          post={post}
          loading={loading}
        />
      </CardScale>
    </PostPreview>
  );
}

/** A post link is looked up once typing stops, not at every letter. */
const POST_LOOKUP_DELAY_MS = 350;
/** How long Add waits for a post's card before adding the bare link. */
const POST_ADD_WAIT_MS = 6000;

/**
 * Paste a Qortal or web link to stick on the Rev as a tappable card. A link
 * to a Torq post or reply comes with its card (`post`) for the Rev to keep.
 */
export function RevLinkPicker({
  onPick,
  onClose,
}: {
  onPick: (url: string, post?: RevPostSnapshot) => void;
  onClose: () => void;
}) {
  const [value, setValue] = useState('');
  const [adding, setAdding] = useState(false);
  const url = cleanRevLink(value);
  const postUrl = url && isRevPostLink(url) ? url : '';
  const [lookup, setLookup] = useState('');
  useEffect(() => {
    const timer = window.setTimeout(
      () => setLookup(postUrl),
      POST_LOOKUP_DELAY_MS
    );
    return () => window.clearTimeout(timer);
  }, [postUrl]);
  const card = useRevPostCard(postUrl, undefined, lookup === postUrl);
  const cardLoading =
    !card.post && (card.loading || (Boolean(postUrl) && lookup !== postUrl));
  // Closed while Add waited for the card: nothing is added after all.
  const openRef = useRef(true);
  useEffect(() => {
    openRef.current = true;
    return () => {
      openRef.current = false;
    };
  }, []);

  const add = async () => {
    if (!url || adding) return;
    if (!postUrl) {
      onPick(url);
      return;
    }
    setAdding(true);
    // Usually ready by now; a slow node doesn't hold the sticker up.
    const post = await Promise.race([
      loadRevPostCard(postUrl),
      new Promise<null>((resolve) =>
        window.setTimeout(() => resolve(null), POST_ADD_WAIT_MS)
      ),
    ]);
    if (openRef.current) onPick(url, post ?? undefined);
  };

  return (
    <ToolShade
      title="Link"
      onClose={onClose}
      action={
        <Action disabled={!url || adding} onClick={() => void add()}>
          {adding ? 'Adding…' : 'Add'}
        </Action>
      }
    >
      <Field
        autoFocus
        value={value}
        readOnly={adding}
        placeholder="qortal://APP/… or https://…"
        aria-label="Link address"
        inputMode="url"
        onChange={(event) => setValue(event.target.value)}
        onKeyDown={(event) => {
          if (event.key === 'Enter') void add();
        }}
      />
      {postUrl ? (
        <PostLinkPreview url={postUrl} post={card.post} loading={cardLoading} />
      ) : url ? (
        <LinkPreviewRow url={url} />
      ) : (
        value.trim() && (
          <span style={{ fontSize: 14, opacity: 0.75 }}>
            Links start with qortal:// or https://
          </span>
        )
      )}
    </ToolShade>
  );
}

const OptionRow = styled('div')({
  display: 'flex',
  alignItems: 'center',
  gap: 6,
  '& .MuiIconButton-root': { color: '#fff' },
});

const AddOption = styled(ButtonBase)({
  alignSelf: 'flex-start',
  padding: '8px 14px',
  borderRadius: 999,
  color: '#fff',
  fontSize: 14,
  fontWeight: 650,
  border: '1.5px dashed rgba(255, 255, 255, 0.45)',
});

export interface RevPollDraft {
  question: string;
  options: RevPollOption[];
}

/** A question with 2 to 4 choices. One poll per Rev. */
export function RevPollTool({
  initial,
  onDone,
  onClose,
}: {
  initial?: RevPollDraft;
  onDone: (draft: RevPollDraft) => void;
  onClose: () => void;
}) {
  const [question, setQuestion] = useState(initial?.question ?? '');
  const [options, setOptions] = useState<RevPollOption[]>(
    initial?.options ?? [
      { id: 'o0', text: 'Yes' },
      { id: 'o1', text: 'No' },
    ]
  );
  const filled = options.filter((option) => option.text.trim());
  const ready = filled.length >= REV_POLL_MIN_OPTIONS;

  const setOption = (id: string, text: string) =>
    setOptions((current) =>
      current.map((option) => (option.id === id ? { ...option, text } : option))
    );

  return (
    <ToolShade
      title="Poll"
      onClose={onClose}
      action={
        <Action
          disabled={!ready}
          onClick={() =>
            onDone({
              question: question.trim(),
              options: filled.map((option) => ({
                ...option,
                text: option.text.trim(),
              })),
            })
          }
        >
          Done
        </Action>
      }
    >
      <Field
        autoFocus
        value={question}
        maxLength={REV_POLL_QUESTION_CHARS}
        placeholder="Ask a question"
        aria-label="Poll question"
        onChange={(event) => setQuestion(event.target.value)}
      />
      {options.map((option, index) => (
        <OptionRow key={option.id}>
          <Field
            value={option.text}
            maxLength={REV_POLL_OPTION_CHARS}
            placeholder={`Choice ${index + 1}`}
            aria-label={`Choice ${index + 1}`}
            onChange={(event) => setOption(option.id, event.target.value)}
          />
          {options.length > REV_POLL_MIN_OPTIONS && (
            <IconButton
              aria-label={`Remove choice ${index + 1}`}
              data-close-x="plain"
              onClick={() =>
                setOptions((current) =>
                  current.filter((item) => item.id !== option.id)
                )
              }
            >
              <CloseIcon />
            </IconButton>
          )}
        </OptionRow>
      ))}
      {options.length < REV_POLL_MAX_OPTIONS && (
        <AddOption
          onClick={() =>
            setOptions((current) => [
              ...current,
              { id: `o${Date.now().toString(36)}`, text: '' },
            ])
          }
        >
          Add a choice
        </AddOption>
      )}
    </ToolShade>
  );
}
