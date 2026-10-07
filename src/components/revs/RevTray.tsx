import {
  useEffect,
  useMemo,
  useRef,
  useState,
  type AnimationEvent,
  type MouseEvent,
} from 'react';
import { ButtonBase } from '@mui/material';
import { keyframes, styled } from '@mui/system';
import AddIcon from '@mui/icons-material/Add';
import { useAtomValue, useSetAtom } from 'jotai';
import { QortalAvatar } from '../QortalAvatar';
import { useRevDraftSummary } from '../../hooks/useRevDraftSummary';
import {
  revEditorOpenAtom,
  revOriginOf,
  revTrayAtom,
  revViewerAtom,
} from '../../state/global/revs';
import type { RevTrayUser } from '../../utils/revTray';
import { prefetchQortalAvatars } from '../../utils/prefetchQortalAvatars';
import { REV_SPRING, playMotion } from '../../utils/revMotion';
import { revRingRules } from '../../styles/revRing';
import { preloadRevEditor, preloadRevViewer } from './revChunks';

/** Bubbles pop in one after another, this far apart, up to the ninth. */
const POP_STAGGER_MS = 45;
const POP_STAGGER_MAX = 8;
/** Your own bubble's key among the popped ones. No name is empty. */
const OWN_BUBBLE = '';

const popIn = keyframes({
  from: { opacity: 0, transform: 'scale(0.6)' },
  to: { opacity: 1, transform: 'none' },
});

/**
 * The same orange on every theme (their accents are all blues), with dark
 * words on it for contrast.
 */
const REV_DRAFT_ORANGE = '#ff9500';

const Tray = styled('div')({
  display: 'flex',
  alignItems: 'center',
  // Rings sit outside the avatars, so neighbours need room between them.
  gap: 16,
  flex: '0 1 auto',
  minWidth: 0,
  // Room for the rings and their glow, which sit outside the avatars, and
  // for the + below yours. The row scrolls sideways, which clips anything
  // outside it, so the room has to be inside.
  padding: '9px 8px',
  overflowX: 'auto',
  overflowY: 'hidden',
  overscrollBehaviorX: 'contain',
  scrollbarWidth: 'none',
  '&::-webkit-scrollbar': { display: 'none' },
  // Your bubble's + reaches past it; the next ring keeps clear.
  '& > :first-of-type': { marginRight: 4 },
  '@media (max-width: 600px)': { gap: 14 },
});

// As large as the top bar allows (70px, 74px on a phone) with the room the
// rings, their glow, and the + need above and below.
const Person = styled('div')({
  position: 'relative',
  flexShrink: 0,
  width: 46,
  height: 46,
  // Springs in the first time it shows; the spring overshoots a little.
  '&[data-pop]': { animation: `${popIn} 0.36s ${REV_SPRING} backwards` },
  '@media (max-width: 600px)': {
    width: 48,
    height: 48,
  },
  '@media (prefers-reduced-motion: reduce)': {
    '&[data-pop]': { animation: 'none' },
  },
});

const Bubble = styled(ButtonBase)(({ theme }) => ({
  width: '100%',
  height: '100%',
  borderRadius: '50%',
  transition: 'transform 0.15s ease',
  '& .MuiAvatar-root': { width: '100%', height: '100%', fontSize: 18 },
  '@media (max-width: 600px)': {
    '& .MuiAvatar-root': { fontSize: 18 },
  },
  // The gold ring, a touch wider here than on posts.
  '--rev-ring-gap': '2px',
  '--rev-ring-width': '2px',
  ...revRingRules(),
  '&:focus-visible': {
    outline: `2px solid ${theme.palette.primary.main}`,
    outlineOffset: 7,
  },
  '@media (hover: hover)': {
    '&:hover': { transform: 'scale(1.06)' },
  },
  '@media (prefers-reduced-motion: no-preference)': {
    '&:active': { transform: 'scale(0.92)' },
  },
  '@media (prefers-reduced-motion: reduce)': {
    transition: 'none',
  },
}));

const PlusButton = styled(ButtonBase)(({ theme }) => ({
  position: 'absolute',
  zIndex: 1,
  right: -7,
  bottom: -7,
  width: 26,
  height: 26,
  borderRadius: '50%',
  display: 'flex',
  alignItems: 'center',
  justifyContent: 'center',
  backgroundColor: theme.palette.primary.main,
  color: theme.palette.primary.contrastText,
  border: `2px solid ${theme.palette.background.default}`,
  boxShadow: '0 2px 6px rgba(0, 0, 0, 0.35)',
  transition: 'transform 0.2s ease',
  '& svg': { fontSize: 20 },
  // A finger needs more than the badge itself: the tap area reaches past it.
  '&::after': {
    content: '""',
    position: 'absolute',
    inset: -6,
    borderRadius: '50%',
  },
  '@media (hover: hover)': {
    '&:hover': { transform: 'scale(1.12)' },
  },
  '@media (max-width: 600px)': {
    right: -6,
    bottom: -6,
    width: 24,
    height: 24,
    '& svg': { fontSize: 18 },
  },
}));

// A tab at the top right of your bubble, saying an unfinished Rev is kept on
// this device. It keeps off the middle of your avatar, so a tap there still
// plays your Revs, and off the + below it.
const DraftPill = styled(ButtonBase)(({ theme }) => ({
  position: 'absolute',
  zIndex: 2,
  // The row keeps 9px above the bubble (Feed's 70px and 74px bars have room
  // for it), and at least 12px to its right: 18px to the next avatar, whose
  // ring takes 4px, or the row's end. The pill rises 6px into the one (its
  // shadow 3px more) and reaches 9px into the other.
  top: -6,
  right: -9,
  height: 14,
  padding: '0 4px',
  borderRadius: 999,
  fontSize: 8,
  fontWeight: 800,
  letterSpacing: '0.06em',
  lineHeight: 1,
  textTransform: 'uppercase',
  backgroundColor: REV_DRAFT_ORANGE,
  color: '#231200',
  // Set apart from the avatar as the + is.
  border: `1.5px solid ${theme.palette.background.default}`,
  boxShadow: '0 1px 4px rgba(0, 0, 0, 0.35)',
  animation: `${popIn} 0.3s ${REV_SPRING}`,
  // A little more to tap, but only up and to the right, away from the
  // avatar.
  '&::after': {
    content: '""',
    position: 'absolute',
    inset: '-3px -3px 0 0',
  },
  '&:focus-visible': {
    outline: `2px solid ${theme.palette.primary.main}`,
    outlineOffset: 2,
  },
  '@media (hover: hover)': {
    '&:hover': { filter: 'brightness(1.08)' },
  },
  '@media (prefers-reduced-motion: reduce)': { animation: 'none' },
}));

function ringOf(user: RevTrayUser | null): 'new' | 'seen' | undefined {
  if (!user?.revs.length) return undefined;
  return user.unseen ? 'new' : 'seen';
}

/** A quick squeeze and spring back. Scale, so the hover transform stays. */
function bounce(element: HTMLElement) {
  void playMotion(
    element,
    [
      { scale: '1' },
      { scale: '0.8', offset: 0.3 },
      { scale: '1.15', offset: 0.65 },
      { scale: '1' },
    ],
    { duration: 380, easing: 'ease-out' }
  );
}

interface RevTrayProps {
  /** The signed-in name. Revs need one. */
  name: string;
}

/**
 * The Revs row in the Home header, where the Torq logo was: your own avatar
 * with a + (and a Draft pill while an unfinished Rev is kept on this
 * device), then everyone whose Revs are fetched and ready to play.
 */
export function RevTray({ name }: RevTrayProps) {
  const openEditor = useSetAtom(revEditorOpenAtom);
  const openViewer = useSetAtom(revViewerAtom);
  const viewerOpen = useAtomValue(revViewerAtom) !== null;
  const tray = useAtomValue(revTrayAtom);
  const { own } = tray;
  // The editor opens on the draft, from the + or the pill alike.
  const draft = useRevDraftSummary(name);
  const draftLabel =
    draft && draft.count > 1
      ? `Open your draft of ${draft.count} Revs`
      : 'Open your draft';
  const plusLabel = draft ? 'New Rev (opens your draft)' : 'New Rev';
  // The row keeps its order while Revs play, so the viewer can shrink back
  // into the right bubble; watched people move along once it closes.
  const [frozen, setFrozen] = useState<string[] | null>(null);
  if (viewerOpen && !frozen) setFrozen(tray.others.map((user) => user.name));
  if (!viewerOpen && frozen) setFrozen(null);
  const others = useMemo(() => {
    if (!frozen) return tray.others;
    const rank = new Map(frozen.map((user, index) => [user, index]));
    const place = (user: string) => rank.get(user) ?? Number.MAX_SAFE_INTEGER;
    return [...tray.others].sort((a, b) => place(a.name) - place(b.name));
  }, [tray.others, frozen]);
  const names = others.map((user) => user.name).join('\n');
  // Bubbles that have popped in. A bubble the row later moves keeps still,
  // rather than popping in again.
  const poppedRef = useRef(new Set<string>());

  // Warm the row's avatars, so bubbles do not pop in one by one.
  useEffect(() => {
    if (names) prefetchQortalAvatars(names.split('\n'));
  }, [names]);

  const popProps = (key: string, index: number) =>
    poppedRef.current.has(key)
      ? {}
      : {
          'data-pop': '',
          style: {
            animationDelay: `${Math.min(index, POP_STAGGER_MAX) * POP_STAGGER_MS}ms`,
          },
          onAnimationEnd: (event: AnimationEvent<HTMLDivElement>) => {
            if (event.target === event.currentTarget) {
              poppedRef.current.add(key);
            }
          },
        };

  // The viewer grows out of the bubble that was tapped.
  const watchOwn = (event: MouseEvent<HTMLElement>) => {
    if (!own?.revs.length) {
      openEditor(true);
      return;
    }
    openViewer({
      people: [{ name: own.name, revs: own.revs }],
      origin: revOriginOf(event.currentTarget),
    });
  };

  // Plays this person, then carries on along the row.
  const watchFrom = (startName: string, from: Element) =>
    openViewer({
      people: others.map((user) => ({ name: user.name, revs: user.revs })),
      startName,
      origin: revOriginOf(from),
    });

  return (
    <Tray role="group" aria-label="Revs" data-testid="rev-tray">
      <Person {...popProps(OWN_BUBBLE, 0)}>
        <Bubble
          aria-label={own?.revs.length ? 'Your Revs' : 'Add to your Revs'}
          title={own?.revs.length ? 'Your Revs' : 'Add to your Revs'}
          data-rev-ring={ringOf(own)}
          data-rev-bubble={name}
          // The viewer or editor starts loading as the finger lands.
          onPointerDown={own?.revs.length ? preloadRevViewer : preloadRevEditor}
          onClick={watchOwn}
          data-testid="rev-tray-own"
        >
          <QortalAvatar name={name} alt="" aria-hidden revRing={false}>
            {name[0]?.toUpperCase()}
          </QortalAvatar>
        </Bubble>
        <PlusButton
          aria-label={plusLabel}
          title={plusLabel}
          className="rev-plus"
          onPointerDown={preloadRevEditor}
          onClick={(event) => {
            bounce(event.currentTarget);
            openEditor(true);
          }}
          data-testid="rev-tray-new"
        >
          <AddIcon />
        </PlusButton>
        {draft && (
          <DraftPill
            aria-label={draftLabel}
            title={draftLabel}
            onPointerDown={preloadRevEditor}
            onClick={(event) => {
              bounce(event.currentTarget);
              openEditor(true);
            }}
            data-testid="rev-tray-draft"
          >
            Draft
          </DraftPill>
        )}
      </Person>
      {others.map((user, index) => (
        <Person key={user.name} {...popProps(user.name, index + 1)}>
          <Bubble
            aria-label={`${user.name}'s Revs${user.unseen ? ', new' : ''}`}
            title={user.name}
            data-rev-ring={ringOf(user)}
            data-rev-bubble={user.name}
            onPointerDown={preloadRevViewer}
            onClick={(event) => watchFrom(user.name, event.currentTarget)}
          >
            <QortalAvatar name={user.name} alt="" aria-hidden revRing={false}>
              {user.name[0]?.toUpperCase()}
            </QortalAvatar>
          </Bubble>
        </Person>
      ))}
    </Tray>
  );
}
