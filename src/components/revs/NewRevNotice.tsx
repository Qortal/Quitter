import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { ButtonBase } from '@mui/material';
import { keyframes, styled } from '@mui/system';
import { useAtom, useAtomValue, useSetAtom } from 'jotai';
import { QortalAvatar } from '../QortalAvatar';
import {
  revAnnouncementsAtom,
  revOriginOf,
  revTrayAtom,
  revViewerAtom,
  type RevAnnouncement,
} from '../../state/global/revs';
import { hiddenUsersAtom } from '../../state/global/settings';
import { isHiddenUser } from '../../utils/contentFilters';
import { newRevLabel } from '../../utils/revTray';
import { REV_EASE_IN, canAnimate, playMotion } from '../../utils/revMotion';

/** How long the pop-up stays before it slips away by itself. */
export const NEW_REV_NOTICE_MS = 6000;

// On `translate`, so it adds to the `transform` that stacks the pill.
const slideIn = keyframes({
  from: { opacity: 0, translate: '0 -14px' },
  to: { opacity: 1, translate: '0 0' },
});

const Pill = styled(ButtonBase)(({ theme }) => ({
  position: 'fixed',
  top: 'calc(env(safe-area-inset-top, 0px) + 12px)',
  left: '50%',
  // Below the side panel and its backdrop (1200).
  zIndex: 1100,
  transform: 'translate(-50%, 0)',
  transition: 'transform 260ms cubic-bezier(0.2, 0.9, 0.25, 1)',
  // Under the new-posts pill (40px tall), which shows only on a phone.
  '&[data-below-posts]': {
    '@media (max-width: 1000px)': { transform: 'translate(-50%, 48px)' },
  },
  display: 'inline-flex',
  alignItems: 'center',
  gap: 8,
  height: 40,
  maxWidth: 'calc(100vw - 32px)',
  padding: '0 16px 0 7px',
  borderRadius: 999,
  backgroundColor: theme.palette.success.main,
  color: theme.palette.success.contrastText,
  boxShadow: '0 6px 18px rgba(0, 0, 0, 0.28)',
  fontSize: 15,
  fontWeight: 800,
  letterSpacing: '-0.01em',
  whiteSpace: 'nowrap',
  animation: `${slideIn} 0.28s cubic-bezier(0.2, 0.8, 0.2, 1)`,
  '@media (prefers-reduced-motion: reduce)': {
    animation: 'none',
    transition: 'none',
  },
}));

const Faces = styled('span')({
  display: 'inline-flex',
  alignItems: 'center',
  flexShrink: 0,
});

const Face = styled(QortalAvatar)(({ theme }) => ({
  width: 28,
  height: 28,
  fontSize: 12,
  border: `2px solid ${theme.palette.success.contrastText}`,
  '& + &': { marginLeft: -9 },
}));

const Label = styled('span')({
  minWidth: 0,
  overflow: 'hidden',
  textOverflow: 'ellipsis',
});

function uniqueNames(announcements: RevAnnouncement[]): string[] {
  return [...new Set(announcements.map((item) => item.name))];
}

interface NewRevNoticeProps {
  /** The top bar is out of view, so the row cannot show the new Revs. */
  active: boolean;
  /** The new-posts pop-up is up, so this one sits under it. */
  belowPosts?: boolean;
}

/**
 * "New Rev from [avatar] Name" while you scroll Home, for Revs from people
 * you follow that have just been fetched in full. A tap plays the Rev.
 */
export function NewRevNotice({
  active,
  belowPosts = false,
}: NewRevNoticeProps) {
  const [announcements, setAnnouncements] = useAtom(revAnnouncementsAtom);
  const { others } = useAtomValue(revTrayAtom);
  const openViewer = useSetAtom(revViewerAtom);
  const hiddenUsers = useAtomValue(hiddenUsersAtom);
  const [shown, setShown] = useState<RevAnnouncement[]>([]);
  // Hiding someone takes their Revs out of the pill at once.
  const visible = useMemo(
    () => shown.filter((item) => !isHiddenUser(item.name, hiddenUsers)),
    [shown, hiddenUsers]
  );
  // Counts pills that slipped away, so the next one is a pill of its own.
  const [batch, setBatch] = useState(0);
  const pillRef = useRef<HTMLButtonElement>(null);
  const facesRef = useRef<HTMLSpanElement>(null);
  const shownRef = useRef(shown);
  shownRef.current = shown;
  const leavingRef = useRef(false);

  // New arrivals pop up only while the row is out of sight.
  useEffect(() => {
    if (!announcements.length) return;
    if (active) {
      setShown((current) => [...current, ...announcements]);
    }
    setAnnouncements([]);
  }, [announcements, active, setAnnouncements]);

  /**
   * Slips up and fades, then goes. Any that arrived meanwhile stay, and pop
   * up in a pill of their own.
   */
  const dismiss = useCallback(() => {
    const pill = pillRef.current;
    if (leavingRef.current) return;
    if (!canAnimate(pill)) {
      setShown([]);
      return;
    }
    leavingRef.current = true;
    pill.style.pointerEvents = 'none';
    const leaving = shownRef.current;
    void playMotion(
      pill,
      [
        { opacity: 1, translate: '0 0' },
        { opacity: 0, translate: '0 -14px' },
      ],
      { duration: 200, easing: REV_EASE_IN, commit: true }
    )
      .catch(() => false)
      .then(() => {
        leavingRef.current = false;
        setBatch((count) => count + 1);
        setShown((current) =>
          current.filter((item) => !leaving.includes(item))
        );
      });
  }, []);

  // Once the row is back in view, it shows them itself.
  useEffect(() => {
    if (!active && shownRef.current.length) dismiss();
  }, [active, dismiss]);

  useEffect(() => {
    if (!shown.length) return;
    const timer = window.setTimeout(dismiss, NEW_REV_NOTICE_MS);
    return () => window.clearTimeout(timer);
  }, [shown, dismiss]);

  if (!visible.length || typeof document === 'undefined') return null;

  const names = uniqueNames(visible);
  const first = visible[0];
  const label = newRevLabel(names);

  const watch = () => {
    const faces = facesRef.current;
    const people = others.map((user) => ({
      name: user.name,
      revs: user.revs,
    }));
    openViewer({
      people: people.some((person) => person.name === first.name)
        ? people
        : [{ name: first.name, revs: [{ ...first, created: 0 }] }],
      startName: first.name,
      startIdentifier: first.identifier,
      // The viewer grows out of the first face in the pill.
      origin: revOriginOf(faces?.firstElementChild ?? faces),
    });
    dismiss();
  };

  return createPortal(
    <Pill
      // Whatever arrived while the last pill slipped away slides in afresh.
      key={batch}
      ref={pillRef}
      onClick={watch}
      aria-label={label}
      data-testid="new-rev-notice"
      data-below-posts={belowPosts ? '' : undefined}
    >
      <Faces ref={facesRef} aria-hidden>
        {names.slice(0, 3).map((name) => (
          <Face key={name} name={name} alt="">
            {name[0]?.toUpperCase()}
          </Face>
        ))}
      </Faces>
      <Label>{label}</Label>
    </Pill>,
    document.body
  );
}
