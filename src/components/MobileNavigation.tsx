import { keyframes } from '@mui/system';
import { headerFill, primarySoft } from '../styles/theme/theme';
import { styled } from '@mui/material/styles';
import {
  FLOATING_SHOW_EASE,
  floatingEntrance,
  floatingMotion,
  glassButton,
  glassButtonDot,
} from '../styles/glassButton';
import { pressable } from '../styles/pressable';
import {
  Badge,
  IconButton,
  SwipeableDrawer,
  Box,
  useMediaQuery,
} from '@mui/material';
import HomeIcon from '@mui/icons-material/Home';
import ExploreIcon from '@mui/icons-material/Explore';
import PersonIcon from '@mui/icons-material/Person';
import NotificationsIcon from '@mui/icons-material/Notifications';
import MenuIcon from '@mui/icons-material/Menu';
import AddIcon from '@mui/icons-material/Add';
import ArrowBackIcon from '@mui/icons-material/ArrowBack';
import KeyboardArrowUpIcon from '@mui/icons-material/KeyboardArrowUp';
import CloseIcon from '@mui/icons-material/Close';
import SettingsIcon from '@mui/icons-material/Settings';
import BookmarkIcon from '@mui/icons-material/Bookmark';
import GroupsIcon from '@mui/icons-material/Groups';
import { useEffect, useState } from 'react';
import { useHideBackDuringReply } from '../hooks/useHideBackDuringReply';
import { isKeyboardOpen, subscribeKeyboardViewport } from '../utils/pageScroll';
import { useGlideToTop } from '../hooks/useGlideToTop';
import { useScrollChromeHidden, useScrolledPast } from '../utils/scrollChrome';
import { useAtomValue } from 'jotai';
import { hasUnreadNotificationsAtom } from '../state/global/notifications';
import { subscriptionsEnabledAtom } from '../state/global/settings';
import { useGlobal } from 'qapp-core';
import { NameSwitcher } from './NameSwitcher';
import { QortalAvatar } from './QortalAvatar';
import { DraftTab } from './DraftTab';
import { useComposerDraftWaiting } from '../hooks/useComposerDraftWaiting';
import { NEW_POST_DRAFT_KEY } from '../utils/composerDrafts';

/** From one floating button's place to the next one up. */
const CORNER_STEP_PX = 64;
/** Scroll to top shows once the page is this far down. */
const SCROLL_TOP_AFTER_PX = 400;
/** Each button up the stack comes in this long after the one below it. */
const STAGGER_MS = 40;
/** Back lifts out of the corner first, then the menu grows in under it. */
const MENU_AFTER_BACK_MS = 90;
// Back glides into the menu's corner as the menu fades from it.
const LOWER = '300ms cubic-bezier(0.4, 0, 0.2, 1)';
const SLIDE_IN = 'cubic-bezier(0.22, 1, 0.36, 1)';
// Moves at once and lands softly, which suits a tap on X and a fling alike.
const SLIDE_OUT = 'cubic-bezier(0.25, 0.8, 0.25, 1)';

interface FloatingButtonProps {
  /** 0 is the corner (menu), 1 above it (post or back), 2 scroll to top. */
  $slot: number;
  $shown: boolean;
  /** Rests one place lower: Back, in the menu's corner while that is away. */
  $lowered?: boolean;
  /** Goes with no fade. */
  $instant?: boolean;
  /** How long it waits before coming in. */
  $delay?: number;
  $accent?: boolean;
}

// Qortal GO's round bottom buttons: menu in the corner, post or back above
// it, then scroll to top. Each grows in where it rests, so none crosses
// another, and they park while you read down the page.
const FloatingButton = styled(IconButton, {
  shouldForwardProp: (prop) =>
    typeof prop !== 'string' || !prop.startsWith('$'),
})<FloatingButtonProps>(
  ({ theme, $slot, $accent = false }) => ({
    ...glassButton(theme, $accent),
    ...glassButtonDot(theme),
    position: 'fixed',
    right: theme.spacing(2),
    bottom: `calc(${20 + $slot * CORNER_STEP_PX}px + var(--torq-safe-bottom))`,
    zIndex: 1000,
    display: 'none',
    '@media (max-width: 1000px)': {
      display: 'flex',
    },
  }),
  ({ $slot }) => floatingEntrance($slot * STAGGER_MS),
  ({ $shown, $lowered = false, $instant = false, $delay = 0 }) =>
    floatingMotion($shown, {
      rest: $lowered ? `translateY(${CORNER_STEP_PX}px)` : 'none',
      delayMs: $delay,
      instant: $instant,
      move: $lowered ? LOWER : undefined,
    })
);

const iconTurnIn = keyframes({
  from: { opacity: 0, transform: 'rotate(-90deg) scale(0.6)' },
});

// Post and Back share a place; the new icon turns in when it changes.
const IconSwap = styled('span')({
  display: 'inline-flex',
  '&[data-turn]': {
    animation: `${iconTurnIn} 220ms ${FLOATING_SHOW_EASE}`,
  },
  '@media (prefers-reduced-motion: reduce)': {
    '&[data-turn]': { animation: 'none' },
  },
});

const DrawerHeader = styled(Box)(({ theme }) => ({
  display: 'flex',
  alignItems: 'center',
  gap: theme.spacing(1),
  padding: theme.spacing(1.5, 1, 1.5, 1.5),
  borderBottom: `1px solid ${theme.palette.divider}`,
  backgroundColor: headerFill(theme, 'chromeStrong'),
}));

const itemIn = keyframes({
  from: { opacity: 0, transform: 'translateX(14px)' },
});

// Each time the side bar opens, its rows settle in one after another, the
// tenth and later ones together.
const ITEM_STAGGER = Object.fromEntries(
  Array.from({ length: 10 }, (_, index) => [
    `&[data-open="true"] > :nth-of-type(${index + 1})`,
    { animationDelay: `${60 + index * 18}ms` },
  ])
);

const DrawerContent = styled(Box)(({ theme }) => ({
  display: 'flex',
  flexDirection: 'column',
  gap: theme.spacing(0.5),
  flex: 1,
  minHeight: 0,
  padding: theme.spacing(1, 2),
  paddingBottom: `calc(${theme.spacing(2)} + var(--torq-safe-bottom))`,
  overflow: 'auto',
  overscrollBehavior: 'contain',
  backgroundColor: theme.palette.background.default,
  '&[data-open="true"] > *': {
    animation: `${itemIn} 260ms ${SLIDE_IN} 240ms backwards`,
  },
  ...ITEM_STAGGER,
  '@media (prefers-reduced-motion: reduce)': {
    '&[data-open="true"] > *': { animation: 'none' },
  },
}));

const MenuButton = styled('button', {
  shouldForwardProp: (prop) => prop !== 'active',
})<{ active?: boolean }>(({ theme, active }) => ({
  display: 'flex',
  alignItems: 'center',
  gap: theme.spacing(2),
  padding: theme.spacing(1.5, 2),
  borderRadius: '12px',
  border: 'none',
  backgroundColor: active ? primarySoft(theme) : 'transparent',
  cursor: 'pointer',
  fontSize: '18px',
  fontWeight: active ? 600 : 400,
  color: active ? theme.palette.primary.main : theme.palette.text.primary,
  width: '100%',
  textAlign: 'left',
  ...pressable(theme, { hover: { backgroundColor: primarySoft(theme) } }),
  '&:disabled': {
    opacity: 0.5,
    cursor: 'not-allowed',
  },
}));

const Divider = styled('div')(({ theme }) => ({
  height: '1px',
  flexShrink: 0,
  backgroundColor: theme.palette.divider,
  margin: theme.spacing(1, 0),
}));

interface MobileNavigationProps {
  activePage?: string;
  onNavigate: (page: string) => void;
  onTweet: () => void;
  /** Hides every button, e.g. while the Home composer has the keyboard. */
  forceHidden?: boolean;
  showFloatingButton?: boolean; // Control whether to show the floating post button
  showBackButton?: boolean;
  onBack?: () => void;
  /**
   * Changes with every navigation, and the side bar closes then: in GO,
   * Android's Back moves the app underneath it.
   */
  routeKey?: string;
}

export function MobileNavigation({
  activePage = 'home',
  onNavigate,
  onTweet,
  forceHidden = false,
  showFloatingButton = true,
  showBackButton = false,
  onBack = () => {},
  routeKey,
}: MobileNavigationProps) {
  const { auth } = useGlobal();
  const subscriptionsEnabled = useAtomValue(subscriptionsEnabledAtom);
  const hasUnread = useAtomValue(hasUnreadNotificationsAtom);
  const chromeHidden = useScrollChromeHidden();
  const scrolledDown = useScrolledPast(SCROLL_TOP_AFTER_PX);
  const glideToTop = useGlideToTop();
  const replying = useHideBackDuringReply();
  // After the Home composer lets go, the buttons wait for the keyboard to
  // finish closing, so they grow in where they rest and not above the keys.
  const [keyboardHold, setKeyboardHold] = useState(false);
  if (forceHidden && !keyboardHold) setKeyboardHold(true);
  useEffect(() => {
    if (forceHidden || !keyboardHold) return;
    const release = () => {
      if (!isKeyboardOpen()) setKeyboardHold(false);
    };
    release();
    return subscribeKeyboardViewport(release);
  }, [forceHidden, keyboardHold]);
  const reduceMotion = useMediaQuery('(prefers-reduced-motion: reduce)');
  const [drawerOpen, setDrawerOpen] = useState(false);
  const [drawerRoute, setDrawerRoute] = useState(routeKey);
  if (drawerRoute !== routeKey) {
    setDrawerRoute(routeKey);
    setDrawerOpen(false);
  }

  const action = showBackButton ? 'back' : showFloatingButton ? 'post' : null;
  const back = action === 'back';
  // The icon turns in when the action changes, not when Torq opens.
  const [firstAction] = useState(action);
  const [actionChanged, setActionChanged] = useState(false);
  if (!actionChanged && action !== firstAction) setActionChanged(true);

  // Nothing floats over a post or reply being written. The buttons go at
  // once: the keyboard resizes the page and would drag fading ones along.
  const typing = forceHidden || keyboardHold || replying;
  const menuShown = !typing && !chromeHidden;
  // Back stays while you read down a page, in the menu's corner.
  const actionShown = !typing && action !== null && (back || !chromeHidden);
  const topShown = menuShown && scrolledDown;

  const handleTweetClick = () => {
    if (!auth?.name) return;
    onTweet();
  };
  // A new post closed before it was sent, kept to finish.
  const postDraftWaiting = useComposerDraftWaiting(NEW_POST_DRAFT_KEY);

  const openDrawer = () => setDrawerOpen(true);
  const closeDrawer = () => setDrawerOpen(false);

  const handleMenuItemClick = (page: string) => {
    if (
      page === 'profile' ||
      page === 'notifications' ||
      page === 'bookmarks' ||
      (subscriptionsEnabled && page === 'groups')
    ) {
      if (!auth?.name) return;
    }
    onNavigate(page);
    setDrawerOpen(false);
  };

  return (
    <>
      {/* Opens the side bar with every page in it. */}
      <FloatingButton
        $slot={0}
        $shown={menuShown}
        $instant={typing}
        $delay={back ? MENU_AFTER_BACK_MS : 0}
        onClick={openDrawer}
        aria-label="Menu"
        aria-expanded={drawerOpen}
        data-torq-notification-bell=""
        data-parked={!menuShown}
      >
        <Badge color="primary" variant="dot" invisible={!hasUnread}>
          <MenuIcon />
        </Badge>
      </FloatingButton>

      {/* Post on Home, Back everywhere else. */}
      <FloatingButton
        $slot={1}
        $shown={actionShown}
        $lowered={back && chromeHidden}
        $instant={typing}
        $delay={back ? 0 : STAGGER_MS}
        $accent={!back}
        onClick={back ? onBack : handleTweetClick}
        disabled={!back && !auth?.name}
        aria-label={
          back
            ? 'Back'
            : postDraftWaiting
              ? 'Create post, your draft is kept'
              : 'Create post'
        }
      >
        <IconSwap
          key={action ?? 'none'}
          data-turn={actionChanged ? '' : undefined}
        >
          {back ? <ArrowBackIcon /> : <AddIcon />}
        </IconSwap>
        {!back && postDraftWaiting ? (
          <DraftTab aria-hidden>Draft</DraftTab>
        ) : null}
      </FloatingButton>

      <FloatingButton
        $slot={2}
        $shown={topShown}
        $instant={typing}
        $delay={2 * STAGGER_MS}
        onClick={glideToTop}
        aria-label="Scroll to top"
      >
        <KeyboardArrowUpIcon />
      </FloatingButton>

      {/* The side bar: every page. A swipe toward the edge closes it; it
          opens only from the button, since an edge swipe is Android's back. */}
      <SwipeableDrawer
        anchor="right"
        transitionDuration={reduceMotion ? 0 : { enter: 360, exit: 260 }}
        SlideProps={{ easing: { enter: SLIDE_IN, exit: SLIDE_OUT } }}
        // Stays built while closed, so opening it reloads nothing.
        ModalProps={{ keepMounted: true }}
        // A shorter drag or a gentler flick than MUI's default closes it.
        hysteresis={0.35}
        minFlingVelocity={350}
        open={drawerOpen}
        onOpen={openDrawer}
        onClose={closeDrawer}
        disableSwipeToOpen
        disableDiscovery
        sx={{
          '& .MuiDrawer-paper': {
            width: '85vw',
            maxWidth: '350px',
            borderRadius: '20px 0 0 20px',
            boxShadow: '-12px 0 40px rgba(0, 0, 0, 0.35)',
          },
        }}
      >
        {/* The account in use, where the side bar's title would be. */}
        <DrawerHeader>
          {/* Its names menu closes with the side bar, which stays built. */}
          <NameSwitcher variant="drawer" open={drawerOpen} />
          <IconButton
            onClick={closeDrawer}
            aria-label="Close menu"
            data-close-x="plain"
            sx={{ flexShrink: 0 }}
          >
            <CloseIcon />
          </IconButton>
        </DrawerHeader>

        <DrawerContent data-open={drawerOpen}>
          <MenuButton
            active={activePage === 'home'}
            onClick={() => handleMenuItemClick('home')}
          >
            <HomeIcon />
            Home
          </MenuButton>
          <MenuButton
            active={activePage === 'profile'}
            onClick={() => handleMenuItemClick('profile')}
            disabled={!auth?.name}
            aria-label="Profile"
          >
            <QortalAvatar
              name={auth?.name ?? undefined}
              alt=""
              aria-hidden
              sx={{ width: 26, height: 26, fontSize: '0.8rem' }}
            >
              {auth?.name?.[0]?.toUpperCase() || (
                <PersonIcon fontSize="small" />
              )}
            </QortalAvatar>
            Profile
          </MenuButton>
          <MenuButton
            active={activePage === 'notifications'}
            onClick={() => handleMenuItemClick('notifications')}
            disabled={!auth?.name}
          >
            <Badge color="primary" variant="dot" invisible={!hasUnread}>
              <NotificationsIcon
                sx={{ color: hasUnread ? 'primary.main' : 'inherit' }}
              />
            </Badge>
            Notifications
          </MenuButton>
          <MenuButton
            active={activePage === 'search'}
            onClick={() => handleMenuItemClick('search')}
          >
            <ExploreIcon />
            Discover
          </MenuButton>

          <Divider />

          <MenuButton
            active={activePage === 'bookmarks'}
            onClick={() => handleMenuItemClick('bookmarks')}
            disabled={!auth?.name}
          >
            <BookmarkIcon />
            Bookmarks
          </MenuButton>
          <MenuButton
            active={activePage === 'settings'}
            onClick={() => handleMenuItemClick('settings')}
          >
            <SettingsIcon />
            Settings
          </MenuButton>

          {subscriptionsEnabled && (
            <MenuButton
              active={activePage === 'groups'}
              onClick={() => handleMenuItemClick('groups')}
              disabled={!auth?.name}
            >
              <GroupsIcon />
              Subscriptions
            </MenuButton>
          )}
        </DrawerContent>
      </SwipeableDrawer>
    </>
  );
}
