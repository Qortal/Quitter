import { keyframes, styled } from '@mui/system';
import { headerFill } from '../styles/theme/theme';
import { HOVER_MEDIA } from '../styles/pressable';
import {
  Typography,
  IconButton,
  Avatar,
  Button,
  CircularProgress,
  alpha,
} from '@mui/material';
import ArrowBackIcon from '@mui/icons-material/ArrowBack';
import PersonAddIcon from '@mui/icons-material/PersonAdd';
import PersonRemoveIcon from '@mui/icons-material/PersonRemove';
import RefreshIcon from '@mui/icons-material/Refresh';
import BlockIcon from '@mui/icons-material/Block';
import LockOpenIcon from '@mui/icons-material/LockOpen';
import {
  lazy,
  Suspense,
  useCallback,
  useMemo,
  useState,
  useEffect,
  useLayoutEffect,
  useRef,
  type KeyboardEvent as ReactKeyboardEvent,
} from 'react';
import { useNavigate, useLocation } from 'react-router-dom';
import {
  QortalMetadata,
  QortalSearchParams,
  ResourceListDisplay,
  useGlobal,
  LoaderListStatus,
} from 'qapp-core';
import { PostData } from './Post';
import { PostWrapper } from './PostWrapper';
import { FeedWindowSlot } from './FeedWindowSlot';
import { QortalDisplayName } from './QortalDisplayName';
import { HiddenUserNotice } from './HiddenUserNotice';
import {
  ENTITY_POST,
  ENTITY_ROOT,
  ENTITY_REPLY,
  GROUP_PRIVATE,
} from '../constants/qdn';
import { useIsFollowing } from '../hooks/useIsFollowing';
import { useFollowerCount } from '../hooks/useFollowerCount';
import { useProfileSubscriptions } from '../hooks/useProfileSubscriptions';
import { LoaderState, LoaderItem, renderFeedLoaderItem } from './LoaderState';
import { HiddenPostRow } from './HiddenPostRow';
import { FollowersList, UserFollowingList } from './pageParts';
import { dropHomeFeedList } from '../utils/homeFeedRefresh';
import { PageWaiting } from './PageWaiting';
import { useFollowingList } from '../hooks/useFollowingList';
import { useFetchProfile } from '../hooks/useFetchProfile';
import { useNameExists } from '../hooks/useNameExists';
import { EditProfileModal } from './EditProfileModal';
import EditIcon from '@mui/icons-material/Edit';
import { useBlockedNames as useBlockedNamesQapp } from 'qapp-core';
import { useBlockedNames } from '../hooks/useBlockedNames';
import { changeBlock } from '../utils/blockActions';
import { useAtom, useAtomValue } from 'jotai';
import { userNamesAtom } from '../state/global/userNames';
import { isPublicNodeAtom } from '../state/global/system';
import {
  hiddenUsersAtom,
  revsHiddenAtom,
  subscriptionsEnabledAtom,
} from '../state/global/settings';
import { ProfileSubscribeButtons } from './ProfileSubscribeButtons';
import { isHiddenUser, removeHiddenUser } from '../utils/contentFilters';
import {
  concealHiddenPublisher,
  revealHiddenPublisher,
} from '../utils/hiddenFeed';
import { usePinnedPost } from '../hooks/usePinnedPost';
import { BioText } from './BioText';
import { ProfileAvatarButton } from './ProfileAvatarButton';
import { ProfileLikes } from './ProfileLikes';
import { RenderBoundary } from './RenderBoundary';
import { rememberLoadedAvatar, useAvatarSrc } from '../utils/loadedAvatar';
import { confirmAvatarMissing } from '../utils/missingAvatars';
import { useTabSwipe } from '../hooks/useTabSwipe';
import {
  glidePageToTop,
  pageScrollTop,
  setPageScrollTop,
  subscribePageScroll,
} from '../utils/pageScroll';
import { usePhoneLayout } from '../hooks/usePhoneLayout';
import { prefersReducedMotion, REV_EASE_OUT } from '../utils/revMotion';
import {
  centredScrollLeft,
  profileTabFromPath,
  profileTabPath,
  tabsFit,
  visibleProfileTabs,
  type ProfileTabId,
} from '../utils/profileTabs';
import { LoadFailed } from './LoadFailed';
import { recordError } from '../utils/errorLog';

const loadProfileRevs = () => import('./revs/ProfileRevs');

// The Revs at the top of Posts come in a file of their own.
const ProfileRevs = lazy(() =>
  loadProfileRevs().then((module) => ({
    default: module.ProfileRevs,
  }))
);

const PHONE_QUERY = '(max-width: 1000px)';
// How the header gives way to the one-row bar, and back.
const BAR_EASE = 'cubic-bezier(0.2, 0.8, 0.2, 1)';

const PageContainer = styled('div')(() => ({
  width: '100%',
  maxWidth: 'var(--torq-center-max, 650px)',
  margin: '0 auto',
  minHeight: 'var(--torq-page-min-height)',
  position: 'relative',
  // Expand when right sidebar is hidden
  '@media (max-width: 1300px)': {
    maxWidth: '100%',
  },
}));

const PageHeader = styled('div')(({ theme }) => ({
  position: 'sticky',
  top: 0,
  background: headerFill(theme),
  backdropFilter: 'blur(20px) saturate(180%)',
  WebkitBackdropFilter: 'blur(20px) saturate(180%)',
  borderBottom: `1px solid ${theme.palette.divider}`,
  padding: theme.spacing(2),
  zIndex: 10,
  display: 'flex',
  alignItems: 'center',
  gap: theme.spacing(2.5),
  boxShadow:
    theme.palette.mode === 'dark'
      ? '0 1px 0 rgba(255, 255, 255, 0.05), 0 2px 8px rgba(0, 0, 0, 0.3)'
      : '0 1px 0 rgba(0, 0, 0, 0.05), 0 2px 8px rgba(0, 0, 0, 0.08)',
  // Mobile adjustments
  [theme.breakpoints.down('sm')]: {
    padding: theme.spacing(1.5),
    gap: theme.spacing(1.5),
  },
  transition: `transform 240ms ${BAR_EASE}, opacity 180ms ease`,
  // Scrolled past the profile: it slides away, and the tabs take its place.
  '[data-compact] > &': {
    transform: 'translateY(-100%)',
    opacity: 0,
    pointerEvents: 'none',
  },
  // Phones have the floating Back button, so only the tabs stay pinned.
  '@media (max-width: 1000px)': {
    position: 'relative',
  },
  '@media (prefers-reduced-motion: reduce)': { transition: 'none' },
}));

const BackButton = styled(IconButton)(({ theme }) => ({
  padding: theme.spacing(1),
  borderRadius: '50%',
  transition: 'all 0.2s ease',
  // A tap would leave the tint and the grown size behind.
  [HOVER_MEDIA]: {
    '&:hover': {
      backgroundColor: alpha(
        theme.palette.primary.main,
        theme.palette.mode === 'dark' ? 0.15 : 0.1
      ),
      transform: 'scale(1.1)',
    },
  },
}));

const UserInfo = styled('div')(({ theme }) => ({
  display: 'flex',
  flexDirection: 'column',
  alignItems: 'stretch',
  gap: theme.spacing(1.5),
  padding: theme.spacing(3),
  borderBottom: `1px solid ${theme.palette.divider}`,
  position: 'relative',
  [theme.breakpoints.down('sm')]: {
    padding: theme.spacing(2),
    gap: theme.spacing(1.5),
  },
}));

const ProfileTop = styled('div')(({ theme }) => ({
  display: 'flex',
  alignItems: 'flex-start',
  gap: theme.spacing(2),
  width: '100%',
  [theme.breakpoints.down('sm')]: {
    flexDirection: 'column',
    alignItems: 'stretch',
  },
}));

const ProfileMain = styled('div')(({ theme }) => ({
  display: 'flex',
  flexDirection: 'column',
  gap: theme.spacing(1.5),
  flex: 1,
  minWidth: 0,
}));

const OwnActions = styled('div')(({ theme }) => ({
  display: 'flex',
  flexDirection: 'column',
  alignItems: 'flex-end',
  justifyContent: 'space-between',
  alignSelf: 'stretch',
  flexShrink: 0,
  gap: theme.spacing(1),
  [theme.breakpoints.down('sm')]: {
    flexDirection: 'row',
    flexWrap: 'nowrap',
    alignItems: 'center',
    justifyContent: 'flex-end',
    alignSelf: 'auto',
    width: '100%',
    '& [data-testid="profile-subscribe-control"]': {
      position: 'absolute',
      top: theme.spacing(2),
      right: theme.spacing(2),
      width: 'auto',
      maxWidth: '46%',
    },
    '& [data-testid="profile-subscribe-control"] .MuiButton-root': {
      flex: '0 0 auto',
      width: 'auto',
      minWidth: 0,
      padding: '4px 10px',
      fontSize: '0.75rem',
    },
  },
}));

const ProfileBio = styled('div')(({ theme }) => ({
  width: '100%',
  fontSize: '0.875rem',
  lineHeight: 1.5,
  whiteSpace: 'pre-wrap',
  overflowWrap: 'break-word',
  wordBreak: 'normal',
  [theme.breakpoints.down('sm')]: {
    fontSize: '0.875rem',
  },
}));

const UserInfoContent = styled('div')(({ theme }) => ({
  display: 'flex',
  alignItems: 'flex-start',
  gap: '16px',
  flex: 1,
  // Mobile adjustments
  [theme.breakpoints.down('sm')]: {
    gap: '12px',
  },
}));

const ButtonContainer = styled('div')(({ theme }) => ({
  display: 'flex',
  flexDirection: 'column',
  gap: theme.spacing(1),
  alignItems: 'flex-end',
  // Mobile adjustments
  [theme.breakpoints.down('sm')]: {
    flexDirection: 'column',
    alignItems: 'stretch',
    width: '100%',
    '& > button': {
      width: '100%',
    },
  },
}));

const FollowRow = styled('div')(({ theme }) => ({
  display: 'flex',
  flexDirection: 'row',
  alignItems: 'center',
  gap: theme.spacing(1),
  [theme.breakpoints.down('sm')]: {
    flexDirection: 'column',
    alignItems: 'stretch',
    width: '100%',
    '& > button, & > [data-testid="profile-subscribe-control"]': {
      width: '100%',
    },
  },
}));

const FollowButton = styled(Button)(({ theme }) => ({
  borderRadius: '20px',
  textTransform: 'none',
  fontWeight: 700,
  padding: theme.spacing(1, 2.5),
  minWidth: '120px',
  transition: 'all 0.2s ease',
  [HOVER_MEDIA]: {
    '&:hover': {
      transform: 'scale(1.05)',
    },
  },
  // Mobile adjustments
  [theme.breakpoints.down('sm')]: {
    minWidth: 'auto',
    padding: theme.spacing(0.875, 2),
    fontSize: '0.875rem',
  },
}));

const BlockButton = styled(Button, {
  shouldForwardProp: (prop) => prop !== 'isBlocked',
})<{ isBlocked?: boolean }>(({ theme, isBlocked }) => ({
  borderRadius: '20px',
  textTransform: 'none',
  fontWeight: 700,
  padding: theme.spacing(1, 2.5),
  minWidth: '120px',
  transition: 'all 0.2s ease',
  borderColor: isBlocked
    ? theme.palette.success.main
    : theme.palette.error.main,
  color: isBlocked ? theme.palette.success.main : theme.palette.error.main,
  [HOVER_MEDIA]: {
    '&:hover': {
      transform: 'scale(1.05)',
      borderColor: isBlocked
        ? theme.palette.success.dark
        : theme.palette.error.dark,
      backgroundColor: isBlocked
        ? theme.palette.mode === 'dark'
          ? 'rgba(46, 125, 50, 0.1)'
          : 'rgba(46, 125, 50, 0.05)'
        : theme.palette.mode === 'dark'
          ? 'rgba(211, 47, 47, 0.1)'
          : 'rgba(211, 47, 47, 0.05)',
    },
  },
  // Mobile adjustments
  [theme.breakpoints.down('sm')]: {
    minWidth: 'auto',
    padding: theme.spacing(0.875, 2),
    fontSize: '0.875rem',
  },
}));

const TabsBar = styled('div')(({ theme }) => {
  const fill = headerFill(theme);
  return {
    position: 'sticky',
    // Right under the header, measured as it renders.
    top: 'var(--profile-header-h, 69px)',
    zIndex: 9,
    display: 'flex',
    alignItems: 'center',
    background: fill,
    backdropFilter: 'blur(20px) saturate(180%)',
    WebkitBackdropFilter: 'blur(20px) saturate(180%)',
    borderBottom: `1px solid ${theme.palette.divider}`,
    transition: `top 240ms ${BAR_EASE}, box-shadow 240ms ease`,
    // The header gone, the tabs rise to the top: one row.
    '[data-compact] > &': {
      top: 0,
      boxShadow:
        theme.palette.mode === 'dark'
          ? '0 2px 8px rgba(0, 0, 0, 0.3)'
          : '0 2px 8px rgba(0, 0, 0, 0.08)',
    },
    '@media (max-width: 1000px)': {
      top: 0,
    },
    '@media (prefers-reduced-motion: reduce)': { transition: 'none' },
    // Touch screens get no blur (index.css): the fill sits on the page
    // colour, so posts don't show through as they pass under.
    '@media (pointer: coarse)': {
      background: `linear-gradient(${fill}, ${fill}) ${theme.palette.background.default}`,
    },
  };
});

// The sides fade only where more tabs wait. The fade sits here, not on the
// bar, so the bar's own fill stays solid.
const TABS_FADE =
  'linear-gradient(to right, transparent 0, #000 var(--tabs-fade-start, 0px), #000 calc(100% - var(--tabs-fade-end, 0px)), transparent 100%)';

// Back and their picture, beside the tabs once the profile is scrolled by.
const TabsLead = styled('div')(({ theme }) => ({
  display: 'flex',
  alignItems: 'center',
  gap: theme.spacing(0.25),
  flex: '0 0 auto',
  maxWidth: 0,
  overflow: 'hidden',
  // Room for the buttons' hover growth and focus rings.
  paddingBlock: 4,
  opacity: 0,
  transform: 'translateX(-10px)',
  transition: [
    `max-width 260ms ${BAR_EASE}`,
    `padding 260ms ${BAR_EASE}`,
    `transform 260ms ${BAR_EASE}`,
    'opacity 200ms ease',
  ].join(', '),
  '[data-compact] &': {
    maxWidth: 112,
    paddingLeft: theme.spacing(1),
    opacity: 1,
    transform: 'none',
  },
  '@media (prefers-reduced-motion: reduce)': { transition: 'none' },
}));

const LeadPicture = styled('button')(({ theme }) => ({
  display: 'inline-flex',
  padding: 4,
  border: 'none',
  borderRadius: '50%',
  background: 'transparent',
  cursor: 'pointer',
  '& .MuiAvatar-root': {
    width: 32,
    height: 32,
    border: `2px solid ${theme.palette.primary.main}`,
    transition: 'transform 0.2s ease',
  },
  [HOVER_MEDIA]: {
    '&:hover .MuiAvatar-root': { transform: 'scale(1.06)' },
  },
  '&:focus-visible': {
    outline: `2px solid ${theme.palette.primary.main}`,
    outlineOffset: -2,
  },
}));

const TabsScroller = styled('div')({
  flex: '1 1 auto',
  minWidth: 0,
  position: 'relative',
  display: 'flex',
  flexWrap: 'nowrap',
  overflowX: 'auto',
  overflowY: 'hidden',
  overscrollBehaviorX: 'contain',
  scrollbarWidth: 'none',
  WebkitOverflowScrolling: 'touch',
  '&::-webkit-scrollbar': {
    display: 'none',
  },
  // More tabs than fit: they keep their size and the row scrolls.
  '&[data-mode="scroll"]': {
    paddingInline: 6,
    maskImage: TABS_FADE,
    WebkitMaskImage: TABS_FADE,
  },
  '&[data-fade-start]': {
    '--tabs-fade-start': '28px',
  },
  '&[data-fade-end]': {
    '--tabs-fade-end': '28px',
  },
});

const Tab = styled('button')<{ active?: boolean }>(({ theme, active }) => ({
  flex: 1,
  padding: theme.spacing(2),
  border: 'none',
  background: 'transparent',
  cursor: 'pointer',
  font: 'inherit',
  fontSize: '15px',
  lineHeight: 1.2,
  fontWeight: active ? 700 : 400,
  color: active ? theme.palette.text.primary : theme.palette.text.secondary,
  transition: 'color 160ms ease, background-color 160ms ease',
  whiteSpace: 'nowrap',
  // A tap on a phone would leave the hover tint behind.
  '@media (hover: hover)': {
    '&:hover': {
      backgroundColor:
        theme.palette.mode === 'dark'
          ? 'rgba(255, 255, 255, 0.03)'
          : 'rgba(0, 0, 0, 0.03)',
    },
  },
  '&:focus-visible': {
    outline: `2px solid ${theme.palette.primary.main}`,
    outlineOffset: -2,
    borderRadius: 8,
  },
  '[data-mode="scroll"] > &': {
    flex: '0 0 auto',
  },
  // Phones: tabs share the width when they all fit, never squeezing a word;
  // otherwise they scroll with room around each one.
  '@media (max-width: 1000px)': {
    flex: '1 1 0',
    minWidth: 'max-content',
    minHeight: 44,
    padding: theme.spacing(1.5, 1),
    fontSize: '14px',
    fontWeight: active ? 700 : 500,
    '[data-mode="scroll"] > &': {
      flex: '0 0 auto',
      padding: theme.spacing(1.5, 1.75),
    },
  },
}));

// Keeps the width of its bold self, so opening a tab never nudges the others.
const TabLabel = styled('span')({
  display: 'inline-flex',
  flexDirection: 'column',
  alignItems: 'center',
  '&::after': {
    content: 'attr(data-text)',
    height: 0,
    overflow: 'hidden',
    visibility: 'hidden',
    fontWeight: 700,
    userSelect: 'none',
    pointerEvents: 'none',
  },
});

// One bar that slides to the open tab.
const TabIndicator = styled('span')(({ theme }) => ({
  position: 'absolute',
  left: 0,
  bottom: 0,
  width: 0,
  height: 4,
  borderRadius: '4px 4px 0 0',
  background: `linear-gradient(135deg, ${theme.palette.primary.main}, ${theme.palette.secondary.main})`,
  pointerEvents: 'none',
  transition: `transform 260ms ${REV_EASE_OUT}, width 260ms ${REV_EASE_OUT}`,
  '&[data-instant]': {
    transition: 'none',
  },
  '@media (prefers-reduced-motion: reduce)': {
    transition: 'none',
  },
  '@media (max-width: 1000px)': {
    height: 3,
    borderRadius: 3,
  },
}));

const UserAvatar = styled(Avatar)(({ theme }) => ({
  width: 80,
  height: 80,
  border: `3px solid ${theme.palette.primary.main}`,
  flexShrink: 0,
  transition: 'transform 0.2s ease',
  'button:hover &': {
    transform: 'scale(1.04)',
  },
  // Mobile adjustments
  [theme.breakpoints.down('sm')]: {
    width: 64,
    height: 64,
    border: `2px solid ${theme.palette.primary.main}`,
  },
}));

const PostsContainer = styled('div')(({ theme }) => ({
  display: 'flex',
  flexDirection: 'column',
  padding: theme.spacing(2, 0),
  overflowAnchor: 'auto', // CSS scroll anchoring to prevent jumps during content loading
  // Sideways swipes change tab; the page still scrolls up and down.
  touchAction: 'pan-y pinch-zoom',
  // A short or empty tab still fills the screen under the tabs, so it can be
  // swiped and the tabs can rest at the top.
  '@media (max-width: 1000px)': {
    minHeight: 'calc(var(--torq-page-min-height) - 44px)',
  },
}));

const tabEnterNext = keyframes({
  from: { opacity: 0, transform: 'translate3d(32px, 0, 0)' },
  to: { opacity: 1, transform: 'none' },
});

const tabEnterPrev = keyframes({
  from: { opacity: 0, transform: 'translate3d(-32px, 0, 0)' },
  to: { opacity: 1, transform: 'none' },
});

// The new tab comes in from the side it was swiped or tapped from. No fill
// mode: a transform left behind would trap position: fixed children.
const TabPanelBody = styled('div')({
  display: 'flex',
  flexDirection: 'column',
  '&[data-enter="next"]': {
    animation: `${tabEnterNext} 220ms ${REV_EASE_OUT}`,
  },
  '&[data-enter="prev"]': {
    animation: `${tabEnterPrev} 220ms ${REV_EASE_OUT}`,
  },
  '@media (prefers-reduced-motion: reduce)': {
    '&[data-enter]': {
      animation: 'none',
    },
  },
});

const LoadingContainer = styled('div')(({ theme }) => ({
  display: 'flex',
  justifyContent: 'center',
  alignItems: 'center',
  padding: theme.spacing(4),
}));

const ErrorContainer = styled('div')(({ theme }) => ({
  display: 'flex',
  flexDirection: 'column',
  alignItems: 'center',
  justifyContent: 'center',
  padding: theme.spacing(6),
  textAlign: 'center',
  gap: theme.spacing(2),
}));

const ErrorIcon = styled('div')(({ theme }) => ({
  fontSize: '64px',
  marginBottom: theme.spacing(2),
}));

const HiddenVisitBanner = styled('div')(({ theme }) => ({
  display: 'flex',
  alignItems: 'center',
  justifyContent: 'space-between',
  flexWrap: 'wrap',
  gap: theme.spacing(1.5),
  margin: theme.spacing(2),
  padding: theme.spacing(1.5, 2),
  borderRadius: theme.spacing(1.5),
  border: `1px solid ${theme.palette.divider}`,
  backgroundColor:
    theme.palette.mode === 'dark'
      ? 'rgba(29, 155, 240, 0.08)'
      : 'rgba(29, 155, 240, 0.06)',
}));

function updateTabFades(strip: HTMLElement) {
  const max = strip.scrollWidth - strip.clientWidth;
  strip.toggleAttribute('data-fade-start', max > 1 && strip.scrollLeft > 1);
  strip.toggleAttribute('data-fade-end', max > 1 && strip.scrollLeft < max - 1);
}

/** What the strip's layout depends on: its width and each label's width. */
function tabStripSize(strip: HTMLElement): string {
  const labels = Array.from(
    strip.querySelectorAll<HTMLElement>('[data-tab-label]'),
    (label) => label.offsetWidth
  );
  return `${strip.clientWidth}:${labels.join(',')}`;
}

/**
 * Fits the tabs side by side or lets them scroll, slides the indicator under
 * the open tab, brings that tab to the middle, and sets the fades. Written
 * straight to the DOM so the profile doesn't render again for it.
 */
function layoutTabStrip(
  strip: HTMLElement,
  indicator: HTMLElement | null,
  instant: boolean
) {
  const phone =
    typeof window.matchMedia === 'function' &&
    window.matchMedia(PHONE_QUERY).matches;
  const labels = Array.from(
    strip.querySelectorAll<HTMLElement>('[data-tab-label]'),
    (label) => label.offsetWidth
  );
  // Labels keep their width in either mode, so this can't flip back and forth.
  if (tabsFit(labels, phone ? 16 : 32, strip.clientWidth)) {
    strip.removeAttribute('data-mode');
  } else {
    strip.setAttribute('data-mode', 'scroll');
  }
  const tab = strip.querySelector<HTMLElement>('[data-active="true"]');
  if (tab && indicator) {
    const label = tab.querySelector<HTMLElement>('[data-tab-label]');
    const width = phone && label ? label.offsetWidth + 12 : tab.offsetWidth;
    const left = tab.offsetLeft + (tab.offsetWidth - width) / 2;
    if (instant) indicator.setAttribute('data-instant', '');
    indicator.style.width = `${width}px`;
    indicator.style.transform = `translateX(${left}px)`;
    if (instant) {
      // Lay out the jump before the transition comes back.
      indicator.getBoundingClientRect();
      indicator.removeAttribute('data-instant');
    }
  }
  if (tab) {
    const left = centredScrollLeft(
      tab.offsetLeft,
      tab.offsetWidth,
      strip.clientWidth,
      strip.scrollWidth
    );
    if (Math.abs(strip.scrollLeft - left) > 1) {
      const behavior = instant || prefersReducedMotion() ? 'auto' : 'smooth';
      if (typeof strip.scrollTo === 'function') {
        strip.scrollTo({ left, behavior });
      } else {
        strip.scrollLeft = left;
      }
    }
  }
  updateTabFades(strip);
}

interface UserFeedProps {
  userName: string;
  onBack?: () => void;
  onLike?: (postId: string, isLiked: boolean) => void;
  onRetweet?: (postId: string, post: PostData) => void;
  onReply?: (postId: string, postName: string) => void;
  onShare?: (postId: string, postName: string) => void;
  onEdit?: (postId: string, post: PostData) => void;
  onDelete?: (post: PostData) => void;
  onPin?: (postId: string, postName: string) => void;
  onPostClick?: (postId: string, postName: string) => void;
  onUserClick?: (userName: string) => void;
  onHashtagClick?: (hashtag: string) => void;
  pinnedPostIds?: Set<string>;
  onFollow?: (targetUserName: string) => void;
  onUnfollow?: (targetUserName: string) => void;
}

export function UserFeed({
  userName,
  onBack = () => {},
  onLike = () => {},
  onRetweet = () => {},
  onReply = () => {},
  onShare = () => {},
  onEdit,
  onDelete,
  onPin,
  onPostClick = () => {},
  onUserClick,
  onHashtagClick,
  onFollow,
  onUnfollow,
}: UserFeedProps) {
  const navigate = useNavigate();
  const location = useLocation();
  const [replyIdentifierPrefix, setReplyIdentifierPrefix] =
    useState<string>('');
  const [groupPostsIdentifierPrefix, setGroupPostsIdentifierPrefix] =
    useState<string>('');
  // A prefix that couldn't be built leaves its tab with Retry. Searching
  // without one would list everything this person published.
  const [replyPrefixFailed, setReplyPrefixFailed] = useState(false);
  const [groupPrefixFailed, setGroupPrefixFailed] = useState(false);
  const [prefixAttempt, setPrefixAttempt] = useState(0);
  const retryPrefixes = () => setPrefixAttempt((count) => count + 1);
  const { identifierOperations, auth, lists } = useGlobal();

  // Check if name exists on Qortal
  const {
    nameExists,
    isChecking: isCheckingName,
    error: nameError,
  } = useNameExists(userName);

  // Check blocked names first (before fetching any data)
  const { blockedNames, hasFetched } = useBlockedNames();
  const { addToBlockedList, removeFromBlockedList } = useBlockedNamesQapp();
  const userNames = useAtomValue(userNamesAtom);
  const isPublicNode = useAtomValue(isPublicNodeAtom);
  const [hiddenUsers, setHiddenUsers] = useAtom(hiddenUsersAtom);
  const subscriptionsEnabled = useAtomValue(subscriptionsEnabledAtom);
  const revsHidden = useAtomValue(revsHiddenAtom);
  const [viewHiddenFeed, setViewHiddenFeed] = useState(false);
  const isBlocked = blockedNames.has(userName);
  const isHidden = isHiddenUser(userName, hiddenUsers);
  const showHiddenNotice = isHidden && !viewHiddenFeed && !isBlocked;
  const showHiddenFeedThisVisit = isHidden && viewHiddenFeed && !isBlocked;

  // Check if the user is trying to view their own name
  const isOwnName = userNames.includes(userName);

  // Only fetch profile and other data if user is not blocked
  const {
    isFollowing,
    isLoading: isFollowLoading,
    failed: followCheckFailed,
    retry: retryFollowCheck,
  } = useIsFollowing(userName);
  const followerCount = useFollowerCount(userName);
  const profileAvatar = useAvatarSrc(userName);
  const phone = usePhoneLayout();
  const { followingCount } = useFollowingList(userName);

  // Fetch user profile for bio (only if not blocked)
  useEffect(() => {
    setViewHiddenFeed(false);
  }, [userName]);

  useLayoutEffect(() => {
    if (!showHiddenFeedThisVisit) {
      concealHiddenPublisher(userName);
      return;
    }
    revealHiddenPublisher(userName);
    return () => concealHiddenPublisher(userName);
  }, [showHiddenFeedThisVisit, userName]);

  const { profile, refetch: refetchProfile } = useFetchProfile(
    isBlocked || showHiddenNotice ? undefined : userName,
    { fetchOnMount: !isBlocked && !showHiddenNotice }
  );
  const { subscriptions: profileSubscriptions, subscriberCount } =
    useProfileSubscriptions(userName, profile?.groups);
  const showSubPosts =
    subscriptionsEnabled && profileSubscriptions.length > 0;
  const { pin: pinnedRef, post: pinnedPost, isLoading: isLoadingPinned } =
    usePinnedPost(isBlocked || showHiddenNotice ? undefined : userName);
  const pinnedPostId = pinnedRef?.postIdentifier;

  // Check if viewing own profile
  const isOwnProfile = auth?.name === userName;

  // State for edit profile modal
  const [isEditProfileOpen, setIsEditProfileOpen] = useState(false);

  const handleFollowClick = () => {
    if (!auth?.name) return; // Don't allow follow/unfollow if no auth.name
    // Unknown, so a follow could be a second one: check again instead.
    if (followCheckFailed) {
      retryFollowCheck();
      return;
    }
    if (isFollowing && onUnfollow) {
      onUnfollow(userName);
    } else if (!isFollowing && onFollow) {
      onFollow(userName);
    }
  };

  const handleBlock = async () => {
    if (!auth?.name) return;

    // Prevent blocking own names
    if (isOwnName && !isBlocked) {
      console.warn('Cannot block your own name');
      return;
    }

    if (isBlocked) {
      // Delete the posts feed list after unblocking to refresh the feed
      if (await changeBlock([userName], false, removeFromBlockedList)) {
        dropHomeFeedList(lists);
      }
    } else {
      await changeBlock([userName], true, addToBlockedList);
    }
  };

  // Revs have no tab of their own: they head Posts, and their old address
  // opens Posts.
  const visibleTabs = visibleProfileTabs(showSubPosts);
  const activeTab = profileTabFromPath(location.pathname, showSubPosts);
  const activeIndex = visibleTabs.findIndex((tab) => tab.id === activeTab);

  // Tabs replace one another, so Back leaves the profile.
  const goToTab = useCallback(
    (id: ProfileTabId) => {
      navigate(profileTabPath(userName, id), { replace: true });
    },
    [navigate, userName]
  );

  // Arrow keys, Home and End move between the tabs.
  const onTabKeyDown = (event: ReactKeyboardEvent<HTMLDivElement>) => {
    const last = visibleTabs.length - 1;
    const index =
      event.key === 'ArrowRight'
        ? Math.min(last, activeIndex + 1)
        : event.key === 'ArrowLeft'
          ? Math.max(0, activeIndex - 1)
          : event.key === 'Home'
            ? 0
            : event.key === 'End'
              ? last
              : null;
    if (index == null) return;
    event.preventDefault();
    const tab = visibleTabs[index];
    if (index !== activeIndex) goToTab(tab.id);
    event.currentTarget
      .querySelector<HTMLElement>(`#profile-tab-${tab.id}`)
      ?.focus({ preventScroll: true });
  };

  // A swipe made before the last one's tab has shown moves on from that tab.
  const pendingTabRef = useRef<number | null>(null);
  const [panel, setPanel] = useState<HTMLDivElement | null>(null);
  const { settle } = useTabSwipe(panel, {
    canGo: (direction) =>
      visibleTabs[(pendingTabRef.current ?? activeIndex) + direction] != null,
    onCommit: (direction) => {
      const index = (pendingTabRef.current ?? activeIndex) + direction;
      const tab = visibleTabs[index];
      if (!tab) return;
      pendingTabRef.current = index;
      goToTab(tab.id);
    },
    label: (direction) =>
      visibleTabs[(pendingTabRef.current ?? activeIndex) + direction]?.label,
  });

  // Which side the new tab comes in from, for swipes and taps alike.
  const [slide, setSlide] = useState({ tab: activeTab, direction: 0 });
  if (slide.tab !== activeTab) {
    const from = visibleTabs.findIndex((tab) => tab.id === slide.tab);
    setSlide({
      tab: activeTab,
      direction: from < 0 ? 0 : Math.sign(activeIndex - from),
    });
  }

  const headerRef = useRef<HTMLDivElement>(null);
  const userInfoRef = useRef<HTMLDivElement>(null);
  const [userInfo, setUserInfoNode] = useState<HTMLDivElement | null>(null);
  const setUserInfo = useCallback((node: HTMLDivElement | null) => {
    userInfoRef.current = node;
    setUserInfoNode(node);
  }, []);
  const [page, setPage] = useState<HTMLDivElement | null>(null);
  const [headerHeight, setHeaderHeight] = useState(0);
  // The tabs stick right under the header, however tall the theme makes it.
  useLayoutEffect(() => {
    const header = headerRef.current;
    if (!page || !header) return;
    const measure = () => {
      page.style.setProperty('--profile-header-h', `${header.offsetHeight}px`);
      setHeaderHeight(header.offsetHeight);
    };
    measure();
    if (typeof ResizeObserver !== 'function') return;
    const observer = new ResizeObserver(measure);
    observer.observe(header);
    return () => observer.disconnect();
  }, [page]);

  // Scrolled past the profile, the header gives way: the tabs rise to the
  // top with Back and their picture beside them, all in one row.
  const [compact, setCompact] = useState(false);
  const compactRef = useRef(false);
  useEffect(() => {
    compactRef.current = compact;
  }, [compact]);
  useEffect(() => {
    if (!userInfo) return;
    // Where the tabs stop: under the header where it stays, else the top.
    const line = phone ? 0 : headerHeight;
    let frame = 0;
    const check = () => {
      frame = 0;
      const rect = userInfo.getBoundingClientRect();
      // Nothing laid out (a hidden page) is never scrolled past.
      setCompact(rect.height > 0 && rect.bottom <= line + 0.5);
    };
    const onScroll = () => {
      if (!frame) frame = window.requestAnimationFrame(check);
    };
    check();
    const stop = subscribePageScroll(onScroll);
    return () => {
      stop();
      window.cancelAnimationFrame(frame);
    };
  }, [userInfo, phone, headerHeight]);

  const shownTabRef = useRef(activeTab);
  useLayoutEffect(() => {
    settle();
    pendingTabRef.current = null;
    if (shownTabRef.current === activeTab) return;
    shownTabRef.current = activeTab;
    // A new tab starts at its first item: if the page had scrolled past the
    // tabs, they go back to the top (under the header where it sticks).
    const info = userInfoRef.current;
    if (!info) return;
    const header = headerRef.current;
    // In one row the tabs stop at the top; otherwise under a pinned header.
    const pinned =
      !compactRef.current &&
      header &&
      window.getComputedStyle(header).position === 'sticky'
        ? header.offsetHeight
        : 0;
    const scrollTop = pageScrollTop();
    const tabsTop = Math.round(
      info.getBoundingClientRect().bottom + scrollTop - pinned
    );
    if (scrollTop > tabsTop) setPageScrollTop(tabsTop);
  }, [activeTab, visibleTabs, settle]);

  // A callback ref, so this also runs when the tabs first appear after the
  // name check.
  const [strip, setStrip] = useState<HTMLDivElement | null>(null);
  const indicatorRef = useRef<HTMLSpanElement>(null);
  const placedTabsRef = useRef<typeof visibleTabs | null>(null);
  useLayoutEffect(() => {
    if (!strip) {
      placedTabsRef.current = null;
      return;
    }
    // Moves on the first layout, or when Sub Posts appears, are instant.
    const instant = placedTabsRef.current !== visibleTabs;
    placedTabsRef.current = visibleTabs;
    layoutTabStrip(strip, indicatorRef.current, instant);
    const onScroll = () => updateTabFades(strip);
    strip.addEventListener('scroll', onScroll, { passive: true });
    // A real size change (the font arriving, a turned phone) lays the strip
    // out again. Observing reports every size once at the start too.
    let size = tabStripSize(strip);
    const observer =
      typeof ResizeObserver === 'function'
        ? new ResizeObserver(() => {
            const next = tabStripSize(strip);
            if (next === size) return;
            size = next;
            layoutTabStrip(strip, indicatorRef.current, true);
          })
        : null;
    observer?.observe(strip);
    strip
      .querySelectorAll('[data-tab-label]')
      .forEach((label) => observer?.observe(label));
    return () => {
      strip.removeEventListener('scroll', onScroll);
      observer?.disconnect();
    };
  }, [strip, activeTab, visibleTabs]);

  // Load the Revs' code once the profile is idle, so coming back to Posts
  // from another tab doesn't wait. Not while Revs are off.
  useEffect(() => {
    if (revsHidden) return;
    const load = () => {
      loadProfileRevs().catch(() => undefined);
    };
    if (typeof window.requestIdleCallback === 'function') {
      const id = window.requestIdleCallback(load, { timeout: 3000 });
      return () => window.cancelIdleCallback(id);
    }
    const timer = window.setTimeout(load, 1500);
    return () => window.clearTimeout(timer);
  }, [revsHidden]);

  // Build the reply identifier prefix
  useEffect(() => {
    const buildReplyPrefix = async () => {
      try {
        if (!identifierOperations) return;
        setReplyPrefixFailed(false);

        const prefix = await identifierOperations.buildSearchPrefix(
          ENTITY_REPLY,
          ''
        );

        if (prefix) {
          setReplyIdentifierPrefix(prefix);
        } else {
          setReplyPrefixFailed(true);
        }
      } catch (error) {
        console.error('Error building reply identifier prefix:', error);
        recordError(error, 'Profile replies');
        setReplyPrefixFailed(true);
      }
    };

    buildReplyPrefix();
  }, [identifierOperations, prefixAttempt]);

  // Build the group posts identifier prefix
  useEffect(() => {
    const buildGroupPostsPrefix = async () => {
      try {
        if (!subscriptionsEnabled || !identifierOperations) return;
        setGroupPrefixFailed(false);

        const prefix = await identifierOperations.buildSearchPrefix(
          null,
          '',
          GROUP_PRIVATE
        );

        if (prefix) {
          setGroupPostsIdentifierPrefix(prefix);
        } else {
          setGroupPrefixFailed(true);
        }
      } catch (error) {
        console.error('Error building group posts identifier prefix:', error);
        recordError(error, 'Profile sub posts');
        setGroupPrefixFailed(true);
      }
    };

    buildGroupPostsPrefix();
  }, [identifierOperations, subscriptionsEnabled, prefixAttempt]);

  const loaderList = useCallback(
    (status: LoaderListStatus) => {
      return (
        <LoaderState
          status={status}
          emptyIcon="📭"
          emptyTitle={`No ${
            activeTab === 'replies'
              ? 'replies'
              : activeTab === 'group-posts'
                ? 'sub posts'
                : 'posts'
          } yet`}
          emptyMessage={
            activeTab === 'replies'
              ? `${userName} hasn't replied to any posts yet.`
              : activeTab === 'group-posts'
                ? `${userName} hasn't created any sub posts yet.`
                : `${userName} hasn't posted anything yet.`
          }
        />
      );
    },
    [activeTab, userName]
  );

  // Search for posts by this specific user
  const userPostsSearch = useMemo((): QortalSearchParams => {
    return {
      service: 'DOCUMENT',
      name: userName,
      exactMatchNames: true,
      identifier: '',
      limit: 20,
      reverse: true,
    };
  }, [userName]);

  // Search for replies by this specific user
  const userRepliesSearch = useMemo((): QortalSearchParams => {
    return {
      service: 'DOCUMENT',
      name: userName,
      exactMatchNames: true,
      identifier: replyIdentifierPrefix,
      prefix: true,
      limit: 20,
      reverse: true,
    };
  }, [userName, replyIdentifierPrefix]);

  // Search for group posts by this specific user
  const userGroupPostsSearch = useMemo((): QortalSearchParams => {
    return {
      service: 'DOCUMENT',
      name: userName,
      exactMatchNames: true,
      identifier: groupPostsIdentifierPrefix,
      prefix: true,
      limit: 20,
      reverse: true,
    };
  }, [userName, groupPostsIdentifierPrefix]);

  const renderPost = useCallback(
    (item: { qortalMetadata: QortalMetadata; data: any }, _index: number) => {
      if (pinnedPostId && item.qortalMetadata.identifier === pinnedPostId) {
        return <HiddenPostRow />;
      }

      return (
        <FeedWindowSlot>
          <PostWrapper
            post={item}
            ignoreHiddenUserFilter={showHiddenFeedThisVisit}
            onLike={onLike}
            onRetweet={onRetweet}
            onReply={onReply}
            onShare={onShare}
            onEdit={onEdit}
            onDelete={onDelete}
            onPin={onPin}
            onClick={onPostClick}
            onUserClick={onUserClick}
            onHashtagClick={onHashtagClick}
            onFollow={onFollow}
            onUnfollow={onUnfollow}
            isPinned={false}
          />
        </FeedWindowSlot>
      );
    },
    [
      onLike,
      onRetweet,
      onReply,
      onShare,
      onEdit,
      onDelete,
      onPin,
      onPostClick,
      onUserClick,
      onHashtagClick,
      onFollow,
      onUnfollow,
      pinnedPostId,
      showHiddenFeedThisVisit,
    ]
  );

  // Show loading state while checking if name exists
  if (isCheckingName) {
    return (
      <PageContainer>
        <PageHeader>
          <BackButton onClick={onBack} size="small">
            <ArrowBackIcon />
          </BackButton>
          <div>
            <Typography variant="h6" fontWeight={700}>
              <QortalDisplayName name={userName} />
            </Typography>
            <Typography variant="caption" color="text.secondary">
              Loading...
            </Typography>
          </div>
        </PageHeader>
        <LoadingContainer>
          <CircularProgress />
        </LoadingContainer>
      </PageContainer>
    );
  }

  // Show error if name doesn't exist
  if (!nameExists) {
    return (
      <PageContainer>
        <PageHeader>
          <BackButton onClick={onBack} size="small">
            <ArrowBackIcon />
          </BackButton>
          <div>
            <Typography variant="h6" fontWeight={700}>
              <QortalDisplayName name={userName} />
            </Typography>
            <Typography variant="caption" color="text.secondary">
              Profile
            </Typography>
          </div>
        </PageHeader>
        <ErrorContainer>
          <ErrorIcon>👤❌</ErrorIcon>
          <Typography variant="h5" fontWeight={700} color="text.primary">
            Name Not Found
          </Typography>
          <Typography variant="body1" color="text.secondary">
            {nameError ||
              `The name "@${userName}" is not registered on Qortal.`}
          </Typography>
          <Typography variant="body2" color="text.secondary" sx={{ mt: 2 }}>
            Please check the spelling and try again.
          </Typography>
        </ErrorContainer>
      </PageContainer>
    );
  }

  if (showHiddenNotice) {
    return (
      <HiddenUserNotice
        userName={userName}
        onBack={onBack}
        onUnhide={() =>
          setHiddenUsers(removeHiddenUser(hiddenUsers, userName))
        }
        onViewFeed={() => setViewHiddenFeed(true)}
      />
    );
  }

  // Show blocked message if user is blocked
  if (isBlocked) {
    return (
      <PageContainer>
        <PageHeader>
          <BackButton onClick={onBack} size="small">
            <ArrowBackIcon />
          </BackButton>
          <div>
            <Typography variant="h6" fontWeight={700}>
              <QortalDisplayName name={userName} />
            </Typography>
            <Typography variant="caption" color="text.secondary">
              Profile
            </Typography>
          </div>
        </PageHeader>
        <ErrorContainer>
          <ErrorIcon>🚫</ErrorIcon>
          <Typography variant="h5" fontWeight={700} color="text.primary">
            User Blocked
          </Typography>
          <Typography variant="body1" color="text.secondary">
            You have blocked @{userName}. You won't see their posts or profile.
          </Typography>
          {auth?.name && !isPublicNode && (
            <ButtonContainer sx={{ mt: 3, alignItems: 'center' }}>
              <BlockButton
                variant="outlined"
                onClick={handleBlock}
                startIcon={<LockOpenIcon />}
                isBlocked={true}
              >
                Unblock
              </BlockButton>
            </ButtonContainer>
          )}
        </ErrorContainer>
      </PageContainer>
    );
  }

  return (
    <PageContainer ref={setPage} data-compact={compact ? '' : undefined}>
      <PageHeader ref={headerRef} inert={compact}>
        <BackButton onClick={onBack} size="small">
          <ArrowBackIcon />
        </BackButton>
        <div>
          <Typography variant="h6" fontWeight={700}>
            <QortalDisplayName name={userName} />
          </Typography>
          <Typography variant="caption" color="text.secondary">
            {visibleTabs[activeIndex]?.label}
          </Typography>
        </div>
      </PageHeader>

      {showHiddenFeedThisVisit ? (
        <HiddenVisitBanner>
          <Typography variant="body2" color="text.secondary">
            Viewing this hidden account for this visit. Their posts stay off
            Home.
          </Typography>
          <Button
            size="small"
            variant="outlined"
            onClick={() =>
              setHiddenUsers(removeHiddenUser(hiddenUsers, userName))
            }
          >
            Unhide
          </Button>
        </HiddenVisitBanner>
      ) : null}

      <UserInfo ref={setUserInfo}>
        <ProfileTop sx={isOwnProfile ? { alignItems: 'stretch' } : undefined}>
          <ProfileMain>
            <UserInfoContent
              sx={isOwnProfile ? { pr: { xs: '7.5rem', sm: 0 } } : undefined}
            >
              <ProfileAvatarButton name={userName}>
                <UserAvatar
                  src={profileAvatar}
                  imgProps={{
                    onLoad: (event) =>
                      rememberLoadedAvatar(
                        userName,
                        event.currentTarget.currentSrc,
                        event.currentTarget
                      ),
                    onError: () => void confirmAvatarMissing(userName),
                  }}
                  alt={`${userName} avatar`}
                >
                  {userName[0]}
                </UserAvatar>
              </ProfileAvatarButton>
              <div style={{ flex: 1, minWidth: 0 }}>
                <Typography
                  variant="h5"
                  fontWeight={700}
                  sx={{
                    fontSize: { xs: '1.25rem', sm: '1.5rem' },
                  }}
                >
                  <QortalDisplayName name={userName} />
                </Typography>
                <Typography
                  variant="body2"
                  color="text.secondary"
                  sx={{
                    fontSize: { xs: '0.875rem', sm: '0.875rem' },
                  }}
                >
                  <QortalDisplayName name={userName} prefix="@" />
                </Typography>
                <Typography
                  variant="caption"
                  color="text.secondary"
                  sx={{
                    mt: 0.5,
                    display: 'block',
                    fontSize: { xs: '0.75rem', sm: '0.75rem' },
                    overflowWrap: 'anywhere',
                  }}
                >
                  {followerCount}{' '}
                  {followerCount === 1 ? 'Follower' : 'Followers'}
                  {subscriberCount != null && (
                    <>
                      {' · '}
                      <span data-testid="profile-subscriber-count">
                        {subscriberCount}{' '}
                        {subscriberCount === 1 ? 'Subscriber' : 'Subscribers'}
                      </span>
                    </>
                  )}
                  {' · '}
                  {followingCount} Following
                </Typography>
              </div>
            </UserInfoContent>
            {isOwnProfile && profile?.bio ? (
              <ProfileBio data-testid="profile-bio">
                <BioText text={profile.bio} />
              </ProfileBio>
            ) : null}
          </ProfileMain>
          {isOwnProfile ? (
            <OwnActions data-testid="profile-own-actions">
              <ProfileSubscribeButtons
                userName={userName}
                groupIds={profile?.groups}
              />
              <IconButton
                onClick={() => setIsEditProfileOpen(true)}
                aria-label="Edit Profile"
                data-testid="profile-edit-bio"
                size="small"
                sx={{
                  border: 1,
                  borderColor: 'divider',
                  // A bigger target for a finger, with no change to the look.
                  '@media (pointer: coarse)': {
                    '&::after': {
                      content: '""',
                      position: 'absolute',
                      inset: -7,
                      borderRadius: '50%',
                    },
                  },
                }}
              >
                <EditIcon fontSize="small" />
              </IconButton>
            </OwnActions>
          ) : (
            <ButtonContainer>
              <FollowRow data-testid="profile-follow-row">
                <FollowButton
                  variant={
                    isFollowing || followCheckFailed ? 'outlined' : 'contained'
                  }
                  color="primary"
                  startIcon={
                    isFollowLoading ? (
                      <CircularProgress size={16} color="inherit" />
                    ) : followCheckFailed ? (
                      <RefreshIcon />
                    ) : isFollowing ? (
                      <PersonRemoveIcon />
                    ) : (
                      <PersonAddIcon />
                    )
                  }
                  onClick={handleFollowClick}
                  disabled={!auth?.name || isFollowLoading}
                  title={
                    followCheckFailed && !isFollowLoading
                      ? `Couldn't check whether you follow ${userName}`
                      : undefined
                  }
                >
                  {isFollowLoading
                    ? 'Loading...'
                    : followCheckFailed
                      ? 'Retry'
                      : isFollowing
                        ? 'Unfollow'
                        : 'Follow'}
                </FollowButton>
                <ProfileSubscribeButtons
                  userName={userName}
                  groupIds={profile?.groups}
                />
              </FollowRow>
              {auth?.name &&
                !isOwnProfile &&
                !isOwnName &&
                !isPublicNode &&
                hasFetched && (
                  <BlockButton
                    variant="outlined"
                    onClick={handleBlock}
                    startIcon={isBlocked ? <LockOpenIcon /> : <BlockIcon />}
                    isBlocked={isBlocked}
                  >
                    {isBlocked ? 'Unblock' : 'Block'}
                  </BlockButton>
                )}
            </ButtonContainer>
          )}
        </ProfileTop>
        {!isOwnProfile && profile?.bio ? (
          <ProfileBio data-testid="profile-bio">
            <BioText text={profile.bio} />
          </ProfileBio>
        ) : null}
      </UserInfo>

      <TabsBar>
        <TabsLead
          inert={!compact}
          aria-hidden={compact ? undefined : true}
          data-testid="profile-tabs-lead"
        >
          {/* Phones have the floating Back button. */}
          {phone ? null : (
            <BackButton onClick={onBack} size="small" aria-label="Back">
              <ArrowBackIcon />
            </BackButton>
          )}
          <LeadPicture
            type="button"
            onClick={() => glidePageToTop()}
            aria-label={`${userName}, back to the top`}
            title={userName}
          >
            <Avatar src={profileAvatar} alt="">
              {userName.charAt(0).toUpperCase()}
            </Avatar>
          </LeadPicture>
        </TabsLead>
        <TabsScroller
          ref={setStrip}
          role="tablist"
          aria-label="Profile sections"
          data-testid="profile-tabs"
          onKeyDown={onTabKeyDown}
        >
          {visibleTabs.map((tab) => {
            const active = tab.id === activeTab;
            return (
              <Tab
                key={tab.id}
                type="button"
                role="tab"
                id={`profile-tab-${tab.id}`}
                aria-selected={active}
                aria-controls="profile-tab-panel"
                tabIndex={active ? 0 : -1}
                active={active}
                data-active={active ? 'true' : undefined}
                data-testid={tab.testId}
                onClick={() => {
                  if (!active) goToTab(tab.id);
                }}
              >
                <TabLabel data-tab-label="" data-text={tab.label}>
                  {tab.label}
                </TabLabel>
              </Tab>
            );
          })}
          <TabIndicator
            ref={indicatorRef}
            aria-hidden="true"
            data-testid="profile-tab-indicator"
          />
        </TabsScroller>
      </TabsBar>

      <PostsContainer
        ref={setPanel}
        role="tabpanel"
        id="profile-tab-panel"
        aria-labelledby={`profile-tab-${activeTab}`}
        data-testid="profile-tab-panel"
      >
        <TabPanelBody
          key={activeTab}
          data-enter={
            slide.direction > 0
              ? 'next'
              : slide.direction < 0
                ? 'prev'
                : undefined
          }
        >
          {activeTab === 'posts' && (
            <>
              {/* Their Revs first: today's and the calendar of the rest. */}
              {!revsHidden ? (
                <RenderBoundary
                  label="Revs couldn't be shown."
                  resetKey={userName}
                >
                  <Suspense fallback={null}>
                    <ProfileRevs key={userName} userName={userName} />
                  </Suspense>
                </RenderBoundary>
              ) : null}
              {isLoadingPinned && !pinnedPost ? <LoaderItem /> : null}
              {pinnedPost ? (
                <div style={{ marginBottom: 20 }}>
                  <PostWrapper
                    post={pinnedPost}
                    ignoreHiddenUserFilter={showHiddenFeedThisVisit}
                    onLike={onLike}
                    onRetweet={onRetweet}
                    onReply={onReply}
                    onShare={onShare}
                    onEdit={onEdit}
                    onDelete={onDelete}
                    onPin={onPin}
                    onClick={onPostClick}
                    onUserClick={onUserClick}
                    onHashtagClick={onHashtagClick}
                    onFollow={onFollow}
                    onUnfollow={onUnfollow}
                    isPinned={true}
                  />
                </div>
              ) : null}
              <ResourceListDisplay
                styles={{
                  gap: 20,
                }}
                retryAttempts={3}
                listName={`user-posts-${userName}`}
                direction="VERTICAL"
                disableVirtualization
                disableScrollTracker
                returnType="JSON"
                loaderList={loaderList}
                entityParams={{
                  entityType: ENTITY_POST,
                  parentId: ENTITY_ROOT,
                }}
                search={userPostsSearch}
                listItem={renderPost}
                loaderItem={renderFeedLoaderItem}
              />
            </>
          )}

          {activeTab === 'likes' && (
            <ProfileLikes
              userName={userName}
              ignoreHiddenUserFilter={showHiddenFeedThisVisit}
              onLike={onLike}
              onRetweet={onRetweet}
              onReply={onReply}
              onShare={onShare}
              onEdit={onEdit}
              onDelete={onDelete}
              onPin={onPin}
              onClick={onPostClick}
              onUserClick={onUserClick}
              onHashtagClick={onHashtagClick}
              onFollow={onFollow}
              onUnfollow={onUnfollow}
            />
          )}

          {activeTab === 'replies' &&
            (replyIdentifierPrefix ? (
              <ResourceListDisplay
                styles={{
                  gap: 20,
                }}
                retryAttempts={3}
                listName={`user-replies-${userName}`}
                direction="VERTICAL"
                disableVirtualization
                disableScrollTracker
                returnType="JSON"
                loaderList={loaderList}
                search={userRepliesSearch}
                listItem={renderPost}
                loaderItem={renderFeedLoaderItem}
              />
            ) : replyPrefixFailed ? (
              <LoadFailed
                title="Couldn't load replies"
                onRetry={retryPrefixes}
              />
            ) : (
              <LoaderState status="LOADING" />
            ))}

          {showSubPosts &&
            activeTab === 'group-posts' &&
            (groupPostsIdentifierPrefix ? (
              <ResourceListDisplay
                styles={{
                  gap: 20,
                }}
                retryAttempts={3}
                listName={`user-group-posts-${userName}`}
                direction="VERTICAL"
                disableVirtualization
                disableScrollTracker
                returnType="JSON"
                loaderList={loaderList}
                search={userGroupPostsSearch}
                listItem={renderPost}
                loaderItem={renderFeedLoaderItem}
              />
            ) : groupPrefixFailed ? (
              <LoadFailed
                title="Couldn't load sub posts"
                onRetry={retryPrefixes}
              />
            ) : (
              <LoaderState status="LOADING" />
            ))}

          {activeTab === 'followers' && (
            <Suspense fallback={<PageWaiting />}>
              <FollowersList userName={userName} onUserClick={onUserClick} />
            </Suspense>
          )}

          {activeTab === 'following' && (
            <Suspense fallback={<PageWaiting />}>
              <UserFollowingList
                userName={userName}
                onUserClick={onUserClick}
              />
            </Suspense>
          )}
        </TabPanelBody>
      </PostsContainer>

      {/* Edit Profile Modal */}
      <EditProfileModal
        open={isEditProfileOpen}
        onClose={() => {
          setIsEditProfileOpen(false);
          refetchProfile();
        }}
        currentProfile={profile}
      />
    </PageContainer>
  );
}
