import { styled } from '@mui/system';
import { headerFill, pinnedHeaderFill } from '../styles/theme/theme';
import { scrollAwayHeader } from '../styles/scrollAway';
import { PostData } from './Post';
import { PostWrapper } from './PostWrapper';
import { FeedWindowSlot } from './FeedWindowSlot';
import { NewPostInput, PostContent } from './NewPostInput';
import { TrendingBar } from './TrendingBar';
import {
  EnumCollisionStrength,
  QortalMetadata,
  QortalSearchParams,
  ResourceListDisplay,
  useGlobal,
  LoaderListStatus,
  type Resource,
} from 'qapp-core';
import {
  ENTITY_POST,
  ENTITY_REPLY,
  ENTITY_REPOST,
  ENTITY_ROOT,
  LIST_POSTS_FEED,
  LIST_POSTS_FEED_FOLLOWING_SUB,
} from '../constants/qdn';
import {
  memo,
  useCallback,
  useLayoutEffect,
  useMemo,
  useState,
  useEffect,
  useRef,
  useSyncExternalStore,
  type ReactNode,
} from 'react';
import { useNavigate } from 'react-router-dom';
import {
  Box,
  Button,
  CircularProgress,
  ToggleButtonGroup,
  ToggleButton,
  useMediaQuery,
} from '@mui/material';
import { LoaderState, renderFeedLoaderItem } from './LoaderState';
import { FeedSearchField } from './feedSearch/FeedSearchField';
import {
  feedSearchTarget,
  postMatchesWords,
  postSearchListName,
  postWordSearches,
} from '../utils/postSearch';
import {
  homeSnapshotReady,
  rememberHomeFilter,
  feedPageIn,
  subscribeHomeSnapshot,
} from '../utils/homeSnapshot';
import { markStartupSettled } from '../utils/startupSettled';
import PublicIcon from '@mui/icons-material/Public';
import PeopleIcon from '@mui/icons-material/People';
import { useFollowedNamesDB } from '../hooks/useFollowingListDB';
import { isMobileGoClient } from '../utils/qdnMemoryCache';
import {
  cachedHashString,
  cachedSearchPrefix,
} from '../utils/qdnResourceSearch';
import {
  buildHomeFeedSecondarySources,
  chunkFollowedNames,
} from '../utils/homeFeedSources';
import { followedPostNotificationSearch } from '../utils/notificationQueries';
import {
  createFeedLoadAhead,
  feedLoadAheadTiming,
  type FeedLoadAhead,
} from '../utils/feedPrefetch';
import { pageScrollTop, setPageScrollTop } from '../utils/pageScroll';
import { useTabSwipe } from '../hooks/useTabSwipe';
import { playTabEnter } from '../utils/tabEnter';
import type { SwipeDirection } from '../utils/tabSwipe';
import {
  primeFeedCounts,
  searchResourcesOverHttp,
  type FeedCountItem,
} from '../utils/feedCounts';
import {
  releaseStalledFeedFetches,
  scrollFeedToTop,
  shouldRefreshFeedAfterIdle,
  subscribeHomeFeedRefresh,
} from '../utils/homeFeedRefresh';
import { fetchReadyNewPosts } from '../utils/readyNewPosts';
import { homeFeedNewestPostInView } from '../utils/newestPostInView';
import { TorqBrandMark } from './TorqBrandMark';
import { RevTray } from './revs/RevTray';
import { NewRevNotice } from './revs/NewRevNotice';
import { NewPostsNotice } from './NewPostsNotice';
import {
  revealScrollChrome,
  useScrollChromeHidden,
} from '../utils/scrollChrome';
import { usePhoneLayout } from '../hooks/usePhoneLayout';
import { PullToRefresh } from './PullToRefresh';
import { useAtom, useAtomValue } from 'jotai';
import {
  feedFilterPreferencesAtom,
  groupPostTimesAtom,
  privateGroupsAtom,
  subscriptionGroupIdsAtom,
} from '../state/global/profile';
import { groupPostPrefix, postingGroupIds } from '../utils/privateGroups';
import {
  hiddenUsersAtom,
  homeTopBarAtom,
  subscriptionsEnabledAtom,
  revsHiddenAtom,
  revTopBarAtom,
  trendingEnabledAtom,
} from '../state/global/settings';
import { followedUsersAtom } from '../state/global/follows';
import { isHiddenUser } from '../utils/contentFilters';
import { newPostPreviewNames } from '../utils/hiddenFeed';
import { RenderBoundary } from './RenderBoundary';

/** Feed cards rendered right away; later ones render a few at a time. */
const FIRST_SCREEN_POSTS = 4;

const FEED_FILTER_DUPLICATES = { enabled: true };

const FeedContainer = styled('div')(() => ({
  width: '100%',
  maxWidth: 'var(--torq-center-max, 650px)',
  margin: '0 auto',
  minHeight: 'var(--torq-app-height)',
  position: 'relative',
  // Expand when right sidebar is hidden
  '@media (max-width: 1300px)': {
    maxWidth: '100%',
  },
  // Hide scrollbar on mobile
  '@media (max-width: 1000px)': {
    '&::-webkit-scrollbar': {
      display: 'none',
    },
    scrollbarWidth: 'none', // Firefox
    msOverflowStyle: 'none', // IE and Edge
  },
}));

const FeedHeader = styled('div')(({ theme }) => ({
  position: 'sticky',
  top: 0,
  ...pinnedHeaderFill(theme),
  backdropFilter: 'blur(20px) saturate(180%)',
  WebkitBackdropFilter: 'blur(20px) saturate(180%)',
  borderBottom: `1px solid ${theme.palette.divider}`,
  zIndex: 10,
  boxShadow:
    theme.palette.mode === 'dark'
      ? '0 1px 0 rgba(255, 255, 255, 0.05), 0 2px 8px rgba(0, 0, 0, 0.3)'
      : '0 1px 0 rgba(0, 0, 0, 0.05), 0 2px 8px rgba(0, 0, 0, 0.08)',
  minHeight: '70px',
  // Same motion as the floating buttons, which flip at the same moment.
  ...scrollAwayHeader(),
  // Mobile adjustments
  [theme.breakpoints.down('sm')]: {
    minHeight: '56px',
  },
}));

// NewPostsNotice's phone pill sits 12px under these heights, so change both
// together.
const FeedHeaderTitle = styled('div')(({ theme }) => ({
  padding: theme.spacing(2.5),
  fontWeight: 700,
  fontSize: '22px',
  letterSpacing: '-0.01em',
  display: 'flex',
  alignItems: 'center',
  gap: theme.spacing(1),
  height: '70px', // Fixed height to prevent jumping
  overflow: 'hidden',
  // Mobile adjustments
  [theme.breakpoints.down('sm')]: {
    padding: theme.spacing(1.5),
    fontSize: '20px',
    gap: theme.spacing(0.75),
    height: '56px',
    // The Rev row's larger avatars get a taller bar on a phone, with a
    // little more room above them than below.
    '&[data-revs]': { height: '74px', paddingTop: theme.spacing(2.5) },
  },
}));

// No bar, just a place at the top of the column for the new-posts pill.
const BareTopBar = styled('div')({
  position: 'sticky',
  top: 0,
  zIndex: 10,
  height: 0,
});

const BarePill = styled('div')({
  position: 'absolute',
  top: 12,
  left: '50%',
  transform: 'translateX(-50%)',
  display: 'flex',
});

const BrandSlot = styled('div')({
  minWidth: 0,
  flex: '1 1 auto',
  display: 'flex',
  alignItems: 'center',
});

const FilterContainer = styled(Box)(({ theme }) => ({
  display: 'flex',
  justifyContent: 'center',
  alignItems: 'center',
  // Search on the left, Everything and Following beside it.
  gap: theme.spacing(1.25),
  padding: theme.spacing(1.5, 2.5),
  borderBottom: `1px solid ${theme.palette.divider}`,
  background: headerFill(theme, 'chromeSoft'),
  // Mobile adjustments. Less padding pays for the taller buttons, so the
  // bar keeps its height.
  [theme.breakpoints.down('sm')]: {
    padding: theme.spacing(0.75, 1.5),
  },
}));

const StyledToggleButtonGroup = styled(ToggleButtonGroup)(({ theme }) => ({
  backgroundColor:
    theme.palette.mode === 'dark'
      ? 'rgba(255, 255, 255, 0.05)'
      : 'rgba(0, 0, 0, 0.03)',
  borderRadius: '9999px',
  border: 'none',
  '& .MuiToggleButtonGroup-grouped': {
    border: 'none',
    borderRadius: '9999px !important',
    margin: theme.spacing(0.4),
    padding: theme.spacing(0.75, 2),
    transition: 'background-color 0.2s ease-in-out, color 0.2s ease-in-out',
    textTransform: 'none',
    fontWeight: 600,
    fontSize: '13px',
    color: theme.palette.text.secondary,
    // Listing :hover keeps a tapped tab dark on a touch screen, where
    // MUI's own reset would otherwise wash it out.
    '&.Mui-selected, &.Mui-selected:hover': {
      backgroundColor: theme.palette.mode === 'dark' ? '#ffffff' : '#1a1a1a',
      color: theme.palette.mode === 'dark' ? '#000000' : '#ffffff',
      fontWeight: 700,
    },
    // Hover only where there is a pointer, so a tap does not leave it lit.
    '@media (hover: hover)': {
      '&:hover': {
        backgroundColor:
          theme.palette.mode === 'dark'
            ? 'rgba(255, 255, 255, 0.08)'
            : 'rgba(0, 0, 0, 0.05)',
      },
      '&.Mui-selected:hover': {
        backgroundColor: theme.palette.mode === 'dark' ? '#f0f0f0' : '#2a2a2a',
      },
    },
    // A comfortable thumb target on a phone, without a taller bar.
    [theme.breakpoints.down('sm')]: {
      margin: theme.spacing(0.3),
      minHeight: 36,
      padding: theme.spacing(0.75, 1.5),
      fontSize: '12.5px',
    },
  },
}));

const StyledToggleButton = styled(ToggleButton)(({ theme }) => ({
  display: 'flex',
  alignItems: 'center',
  gap: theme.spacing(0.6),
  '& .MuiSvgIcon-root': {
    fontSize: '16px',
  },
  '&.Mui-disabled': {
    opacity: 0.4,
    cursor: 'not-allowed',
  },
  // Mobile adjustments
  [theme.breakpoints.down('sm')]: {
    gap: theme.spacing(0.4),
    '& .MuiSvgIcon-root': {
      fontSize: '14px',
    },
  },
}));

/** Everything and Following. On a narrow row they step aside while searching. */
const FilterToggleSlot = styled('div', {
  shouldForwardProp: (prop) => prop !== '$hidden',
})<{ $hidden: boolean }>(({ theme, $hidden }) => ({
  display: 'flex',
  flex: '0 0 auto',
  maxWidth: $hidden ? 0 : 480,
  // The row's gap goes with them.
  marginLeft: $hidden ? theme.spacing(-1.25) : 0,
  opacity: $hidden ? 0 : 1,
  visibility: $hidden ? 'hidden' : 'visible',
  overflow: 'hidden',
  transition: $hidden
    ? 'max-width 240ms cubic-bezier(0.2, 0.9, 0.25, 1), margin-left 240ms cubic-bezier(0.2, 0.9, 0.25, 1), opacity 120ms ease, visibility 0s linear 240ms'
    : 'max-width 240ms cubic-bezier(0.2, 0.9, 0.25, 1), margin-left 240ms cubic-bezier(0.2, 0.9, 0.25, 1), opacity 200ms ease 60ms',
  '@media (prefers-reduced-motion: reduce)': { transition: 'none' },
}));

const PostsContainer = styled('div')(({ theme }) => ({
  display: 'flex',
  flexDirection: 'column',
  padding: theme.spacing(2, 0),
  overflowAnchor: 'auto', // CSS scroll anchoring to prevent jumps during content loading
  // Sideways swipes move between Everything and Following; the page still
  // scrolls up and down.
  touchAction: 'pan-y pinch-zoom',
}));

// What the posts box holds, which comes in from the side when the feed
// changes.
const FeedPanelBody = styled('div')({
  display: 'flex',
  flexDirection: 'column',
});

const NO_NAMES: string[] = [];

interface FeedTopBarProps {
  /** False while another page covers the feed. */
  active: boolean;
  /** The Rev row leads the bar, which makes it taller on a phone. */
  revs: boolean;
  /** The "new posts" pill, once the feed has loaded. */
  newPosts?: { names: string[]; onClick: () => void };
  /**
   * No bar (Settings' Top bar on Home is off): the composer comes first,
   * and only the pill shows, at the top.
   */
  bare?: boolean;
  children: ReactNode;
}

/**
 * The home header, which slips away while you scroll down. It follows the
 * shared scroll state by itself, so a flip re-renders the bar and its pills
 * and not every post. While another page covers the feed it stays put.
 */
function FeedTopBar(props: FeedTopBarProps) {
  const hidden = useScrollChromeHidden();
  return <FeedTopBarView {...props} hidden={props.active && hidden} />;
}

const FeedTopBarView = memo(function FeedTopBarView({
  active,
  revs,
  newPosts,
  bare = false,
  hidden,
  children,
}: FeedTopBarProps & { hidden: boolean }) {
  const postNames = newPosts?.names ?? NO_NAMES;
  if (bare) {
    return (
      <BareTopBar data-testid="feed-top-panel" data-bare="">
        {newPosts ? (
          <BarePill>
            <NewPostsNotice
              names={postNames}
              active={active}
              // A phone's pill sits at the top, where a bar would have gone.
              headerHidden
              onClick={newPosts.onClick}
            />
          </BarePill>
        ) : null}
      </BareTopBar>
    );
  }
  return (
    <>
      <FeedHeader data-testid="feed-top-panel" data-hidden={hidden}>
        <FeedHeaderTitle data-revs={revs ? '' : undefined}>
          {children}
          {newPosts ? (
            <NewPostsNotice
              names={postNames}
              active={active}
              headerHidden={hidden}
              revs={revs}
              onClick={newPosts.onClick}
            />
          ) : null}
        </FeedHeaderTitle>
      </FeedHeader>
      {revs ? (
        <NewRevNotice active={hidden} belowPosts={postNames.length > 0} />
      ) : null}
    </>
  );
});

interface FeedProps {
  posts?: PostData[];
  onNewPost?: (content: PostContent) => void | Promise<void>;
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
  onFollow?: (userName: string) => void;
  onUnfollow?: (userName: string) => void;
  userAvatar?: string;
  userName?: string;
  isPublishing?: boolean;
  pinnedPostIds?: Set<string>;
  onInputFocusChange?: (isFocused: boolean) => void; // Callback when input focus changes
  /** False while another page covers the feed. The list stays mounted. */
  active?: boolean;
}

export function Feed({
  onNewPost = () => {},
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
  userAvatar,
  userName = 'User',
  isPublishing = false,
  pinnedPostIds = new Set(),
  onInputFocusChange,
  active = true,
}: FeedProps) {
  const [feedFilterPreferences, setFeedFilterPreferences] = useAtom(
    feedFilterPreferencesAtom
  );
  const { identifierOperations, auth, lists } = useGlobal();
  const trendingEnabled = useAtomValue(trendingEnabledAtom);
  const revsHidden = useAtomValue(revsHiddenAtom);
  const revTopBar = useAtomValue(revTopBarAtom);
  // Revs take the logo's and slogan's place unless Revs, or just their heads
  // up here, are off in Settings. They need a name.
  const brandLead =
    !revsHidden && revTopBar && auth?.name ? (
      <RenderBoundary quiet>
        <RevTray name={auth.name} />
      </RenderBoundary>
    ) : undefined;
  // With only the logo to show, the bar can go, so Home starts with the
  // composer.
  const homeTopBar = useAtomValue(homeTopBarAtom);
  const bareTop = !brandLead && !homeTopBar;
  const subscriptionsEnabled = useAtomValue(subscriptionsEnabledAtom);
  const hiddenUsers = useAtomValue(hiddenUsersAtom);
  const [pageVisible, setPageVisible] = useState(
    () => typeof document === 'undefined' || !document.hidden
  );
  const showingNewPosts = useRef(false);
  const activeRef = useRef(active);
  activeRef.current = active;
  const phone = usePhoneLayout();
  const navigate = useNavigate();
  // The search beside Everything and Following: words search posts in the
  // feed's place; a #tag or @name opens its own page.
  const [wordSearch, setWordSearch] = useState<{
    query: string;
    words: string[];
  } | null>(null);
  // A narrow row has room for the field or the feed buttons, not both.
  const narrowFilter = useMediaQuery('(max-width: 599.95px)');
  const [searchOpen, setSearchOpen] = useState(false);

  // Check if user is authenticated
  const isAuthenticated = !!auth?.name;

  // Create a unique key for this address-name combination
  const userKey = useMemo(() => {
    if (!auth?.address || !userName || !isAuthenticated) return null;
    return `${auth.address}-${userName}`;
  }, [auth?.address, userName, isAuthenticated]);

  // Get the saved preference or default to 'all'
  // Always default to 'all' if not authenticated
  const savedFilter = useMemo(() => {
    if (!isAuthenticated || !userKey) return 'all';
    return feedFilterPreferences[userKey] || 'all';
  }, [userKey, feedFilterPreferences, isAuthenticated]);

  const [feedFilter, setFeedFilterState] = useState<'all' | 'following'>(
    savedFilter
  );
  const feedFilterRef = useRef(feedFilter);
  feedFilterRef.current = feedFilter;
  // Set when the reader picks the other feed, by a tap or a swipe, rather
  // than their saved choice arriving.
  const feedChangedRef = useRef(false);

  // Update local state when saved preference changes or authentication status changes
  useEffect(() => {
    if (!isAuthenticated) {
      setFeedFilterState('all');
    } else {
      setFeedFilterState(savedFilter);
    }
  }, [savedFilter, isAuthenticated]);

  // The next open shows the last Home page at once only after All.
  useEffect(() => {
    if (isAuthenticated) rememberHomeFilter(feedFilter);
  }, [feedFilter, isAuthenticated]);
  // Home's list waits a moment for the last page kept on this device.
  const snapshotRead = useSyncExternalStore(
    subscribeHomeSnapshot,
    homeSnapshotReady,
    () => true
  );

  // Wrapper function to update both local state and persistent storage
  const setFeedFilter = useCallback(
    (newFilter: 'all' | 'following') => {
      // Don't allow changing to 'following' if not authenticated
      if (!isAuthenticated && newFilter === 'following') return;

      if (newFilter !== feedFilterRef.current) feedChangedRef.current = true;
      setFeedFilterState(newFilter);
      if (userKey) {
        setFeedFilterPreferences((prev) => ({
          ...prev,
          [userKey]: newFilter,
        }));
      }
    },
    [userKey, setFeedFilterPreferences, isAuthenticated]
  );

  // Swipe the posts sideways for the other feed: left for Following, right
  // for Everything.
  const followingLabel = subscriptionsEnabled
    ? 'Following & Subs'
    : 'Following';
  const [postsNode, setPostsNode] = useState<HTMLDivElement | null>(null);
  const filterRef = useRef<HTMLDivElement>(null);
  const { settle: settleFeedSwipe } = useTabSwipe(postsNode, {
    canGo: (direction: SwipeDirection) =>
      direction === 1
        ? feedFilter === 'all' && isAuthenticated
        : feedFilter === 'following',
    onCommit: (direction) =>
      setFeedFilter(direction === 1 ? 'following' : 'all'),
    label: (direction) => (direction === 1 ? followingLabel : 'Everything'),
  });

  const feedBodyRef = useRef<HTMLDivElement>(null);
  const shownFilterRef = useRef(feedFilter);
  // From far down the page, the filter goes back up to just under the
  // header, so a new list starts at its first post.
  const bringFilterUp = useCallback(() => {
    const filter = filterRef.current;
    if (!filter) return;
    const header = document.querySelector<HTMLElement>(
      '[data-testid="feed-top-panel"]'
    );
    const scrollTop = pageScrollTop();
    const filterTop = Math.round(
      filter.getBoundingClientRect().top +
        scrollTop -
        (header?.offsetHeight ?? 0)
    );
    if (scrollTop > filterTop) setPageScrollTop(Math.max(0, filterTop));
  }, []);
  useLayoutEffect(() => {
    settleFeedSwipe();
    if (shownFilterRef.current === feedFilter) return;
    shownFilterRef.current = feedFilter;
    const picked = feedChangedRef.current;
    feedChangedRef.current = false;
    if (!picked) return;
    // It comes in from the side it was swiped or tapped from.
    playTabEnter(feedBodyRef.current, feedFilter === 'following' ? 1 : -1);
    bringFilterUp();
  }, [bringFilterUp, feedFilter, settleFeedSwipe]);

  const runFeedSearch = useCallback(
    (raw: string): string => {
      const target = feedSearchTarget(raw);
      if (!target) return raw;
      if (target.kind === 'hashtag') {
        onHashtagClick?.(target.tag);
        return '';
      }
      if (target.kind === 'person') {
        navigate(`/search/creators?q=${encodeURIComponent(target.name)}`);
        return '';
      }
      setWordSearch({ query: target.query, words: target.words });
      bringFilterUp();
      return target.query;
    },
    [bringFilterUp, navigate, onHashtagClick]
  );
  const clearFeedSearch = useCallback(() => {
    setWordSearch(null);
    bringFilterUp();
  }, [bringFilterUp]);

  const [searchPrefix, setSearchPrefix] = useState<string | null>(null);
  const [replySearchPrefix, setReplySearchPrefix] = useState<string | null>(
    null
  );
  const [repostSearchPrefix, setRepostSearchPrefix] = useState<string | null>(
    null
  );
  const [viewerNameHash, setViewerNameHash] = useState<string | null>(null);
  const [hasNewDataItem, setHasNewDataItem] = useState(false);
  const helperListMethodsRef = useRef<any>(null);
  const [namesOfNewData, setNamesOfNewData] = useState<string[]>([]);
  const preparedNewPostIds = useRef(new Set<string>());
  const prepareToken = useRef(0);
  const addNewResourcesRef = useRef(lists.addNewResources);
  addNewResourcesRef.current = lists.addNewResources;

  useEffect(() => {
    let hiddenAt = 0;
    const onVisibility = () => {
      if (document.hidden) {
        hiddenAt = Date.now();
        return;
      }
      const away = hiddenAt ? Date.now() - hiddenAt : 0;
      hiddenAt = 0;
      if (!shouldRefreshFeedAfterIdle(away)) return;
      const release = (
        globalThis as { __torqReleaseRequestQueues?: () => void }
      ).__torqReleaseRequestQueues;
      release?.();
      helperListMethodsRef.current?.resetSearch();
    };
    document.addEventListener('visibilitychange', onVisibility);
    return () => document.removeEventListener('visibilitychange', onVisibility);
  }, []);

  useEffect(() => {
    const onVisibility = () => setPageVisible(!document.hidden);
    document.addEventListener('visibilitychange', onVisibility);
    return () => document.removeEventListener('visibilitychange', onVisibility);
  }, []);
  // Look for new posts only while the feed is on screen. A covered or hidden
  // feed was still searching every 20 s (40 s on GO) and fetching the bodies.
  const pollNewPosts = active && pageVisible;

  const postsRef = useRef<HTMLDivElement | null>(null);
  const attachPosts = useCallback((element: HTMLDivElement | null) => {
    postsRef.current = element;
    setPostsNode(element);
  }, []);
  const loadAheadRef = useRef<FeedLoadAhead | null>(null);
  const listStateRef = useRef({ items: 0, loading: true });

  // Keep a few screens of posts loaded below the reader while they scroll,
  // so reaching the end of the loaded feed does not mean waiting for a page.
  useEffect(() => {
    if (!active) return;
    const phoneNow = () => window.matchMedia('(max-width: 1000px)').matches;
    const loadAhead = createFeedLoadAhead({
      measure: () => {
        const list = postsRef.current;
        const { items, loading } = listStateRef.current;
        if (!list || items === 0 || loading) return null;
        const viewport =
          window.innerHeight || document.documentElement.clientHeight || 0;
        const bottom = list.getBoundingClientRect().bottom;
        return {
          below: bottom - viewport,
          viewport,
          end: bottom + pageScrollTop(),
        };
      },
      loadMore: () => {
        const loadMore = helperListMethodsRef.current?.loadMore;
        return typeof loadMore === 'function'
          ? Promise.resolve(loadMore())
          : null;
      },
      phone: phoneNow,
    });
    loadAheadRef.current = loadAhead;

    let timer = 0;
    const onScroll = () => {
      if (timer) return;
      timer = window.setTimeout(() => {
        timer = 0;
        loadAhead.check();
      }, feedLoadAheadTiming(phoneNow()).checkMs);
    };
    const onVisibility = () => {
      if (!document.hidden) onScroll();
    };
    document.addEventListener('scroll', onScroll, {
      capture: true,
      passive: true,
    });
    window.addEventListener('resize', onScroll, { passive: true });
    document.addEventListener('visibilitychange', onVisibility);
    onScroll();
    return () => {
      loadAhead.stop();
      if (loadAheadRef.current === loadAhead) loadAheadRef.current = null;
      window.clearTimeout(timer);
      document.removeEventListener('scroll', onScroll, { capture: true });
      window.removeEventListener('resize', onScroll);
      document.removeEventListener('visibilitychange', onVisibility);
    };
  }, [active]);

  // Likes, reposts, replies and SuperLikes for all loaded posts in four
  // searches. Started before the cards look for their own counts, which then
  // wait for it.
  const primeCountsRef = useRef<(items: FeedCountItem[]) => void>(() => {});
  primeCountsRef.current = (items) => {
    if (
      !identifierOperations ||
      !searchPrefix ||
      !replySearchPrefix ||
      !repostSearchPrefix
    ) {
      return;
    }
    void primeFeedCounts(items, {
      postPrefix: searchPrefix,
      replyPrefix: replySearchPrefix,
      repostPrefix: repostSearchPrefix,
      groupPrefixes: groupSearchPrefixes ?? [],
      hash: (value) =>
        cachedHashString(
          identifierOperations as unknown as Parameters<
            typeof cachedHashString
          >[0],
          value,
          EnumCollisionStrength.HIGH
        ),
      search: searchResourcesOverHttp,
    });
  };

  const onListResults = useCallback(
    (results: { resourceItems?: unknown[]; isLoadingList?: boolean }) => {
      listStateRef.current = {
        items: results.resourceItems?.length || 0,
        loading: Boolean(results.isLoadingList),
      };
      if (results.resourceItems?.length) {
        primeCountsRef.current(results.resourceItems as FeedCountItem[]);
      }
      // Work the open put off may start (startupSettled).
      if (feedPageIn(results.resourceItems, results.isLoadingList)) {
        markStartupSettled();
      }
      // A finished page or refresh can leave the screen short of posts.
      window.setTimeout(() => loadAheadRef.current?.check(), 0);
    },
    []
  );

  /** Refetch without clearing rows. Resolves once the latest page is in. */
  const reloadFeedList = useCallback((): Promise<unknown> => {
    showingNewPosts.current = false;
    preparedNewPostIds.current.clear();
    prepareToken.current += 1;
    setHasNewDataItem(false);
    setNamesOfNewData([]);
    return Promise.resolve(helperListMethodsRef.current?.resetSearch());
  }, []);

  useEffect(() => {
    return subscribeHomeFeedRefresh(() => {
      void reloadFeedList();
    });
  }, [reloadFeedList]);

  const pullRefreshFeed = useCallback(() => {
    releaseStalledFeedFetches();
    return reloadFeedList();
  }, [reloadFeedList]);
  const fetchFollowedNames = useFollowedNamesDB();
  const [followingNames, setFollowingNames] = useState<string[] | null>(null);
  const [feedSourcesReady, setFeedSourcesReady] = useState(false);
  // Private groups with Torq posts. Any member's posts show, except in a
  // subscription group, where only its owner's do.
  const privateGroups = useAtomValue(privateGroupsAtom);
  const groupPostTimes = useAtomValue(groupPostTimesAtom);
  const subscriptionGroupIds = useAtomValue(subscriptionGroupIdsAtom);
  const postingGroupsKey = postingGroupIds(groupPostTimes).join(',');
  const groupSourcesKey = useMemo(() => {
    if (groupPostTimes === null) return null;
    const subscriptions = new Set(subscriptionGroupIds || []);
    const posting = new Set(postingGroupsKey.split(',').map(Number));
    return JSON.stringify(
      (privateGroups || [])
        .filter((group) => posting.has(group.groupId))
        .map((group) => [
          group.groupId,
          subscriptions.has(group.groupId) ? group.ownerName : '',
        ])
    );
  }, [groupPostTimes, postingGroupsKey, privateGroups, subscriptionGroupIds]);
  const [groupSources, setGroupSources] = useState<
    { prefix: string; names?: string[] }[] | null
  >(null);

  // Build the search prefix for the secondary data source
  useEffect(() => {
    if (!identifierOperations) return;
    let cancelled = false;
    const buildPrefix = async () => {
      try {
        const [followedNames, prefix, replyPrefix, repostPrefix] =
          await Promise.all([
            fetchFollowedNames(),
            cachedSearchPrefix(identifierOperations, ENTITY_POST, ENTITY_ROOT),
            cachedSearchPrefix(identifierOperations, ENTITY_REPLY, ''),
            cachedSearchPrefix(identifierOperations, ENTITY_REPOST, ''),
          ]);
        if (cancelled) return;
        setFollowingNames(followedNames);
        setSearchPrefix(prefix || null);
        setReplySearchPrefix(replyPrefix || null);
        setRepostSearchPrefix(repostPrefix || null);
        if (auth?.name) {
          const hashedName = await cachedHashString(
            identifierOperations,
            auth.name,
            EnumCollisionStrength.HIGH
          );
          if (cancelled) return;
          setViewerNameHash(hashedName || null);
        } else {
          setViewerNameHash(null);
        }
        setFeedSourcesReady(true);
      } catch (error) {
        console.error('Failed to build search prefix:', error);
        if (!cancelled) setFeedSourcesReady(true);
      }
    };

    buildPrefix();
    return () => {
      cancelled = true;
    };
  }, [fetchFollowedNames, identifierOperations, auth?.name]);

  // One source per private group with posts. Waits for the groups (kept on
  // the device after the first open), so the list is built once.
  useEffect(() => {
    if (!identifierOperations || groupSourcesKey === null) return;
    let cancelled = false;
    const wanted = JSON.parse(groupSourcesKey) as [number, string][];
    void Promise.all(
      wanted.map(async ([groupId, ownerName]) => ({
        prefix: await groupPostPrefix(groupId, identifierOperations),
        ...(ownerName ? { names: [ownerName] } : {}),
      }))
    )
      .then((sources) => {
        if (!cancelled) setGroupSources(sources);
      })
      .catch((error) => {
        console.error('Failed to build group sources:', error);
        if (!cancelled) setGroupSources([]);
      });
    return () => {
      cancelled = true;
    };
  }, [groupSourcesKey, identifierOperations]);
  const groupSearchPrefixes = useMemo(
    () => groupSources?.map((source) => source.prefix) ?? null,
    [groupSources]
  );

  // The feed stays mounted under other pages, so a follow or unfollow made
  // there must reach the Following sources and the "not following" prompt.
  // Following saves to IndexedDB before it refreshes this atom.
  const followedUsers = useAtomValue(followedUsersAtom);
  useEffect(() => {
    let cancelled = false;
    void fetchFollowedNames().then((names) => {
      if (cancelled) return;
      // Leave the first read to buildPrefix, and keep the same array when
      // nothing changed so the list does not fetch again.
      setFollowingNames((prev) =>
        prev === null ||
        (prev.length === names.length &&
          prev.every((name, i) => name === names[i]))
          ? prev
          : names
      );
    });
    return () => {
      cancelled = true;
    };
  }, [fetchFollowedNames, followedUsers]);

  // An empty Following tab with no follows says why, and offers a way on.
  const followsNobody =
    feedFilter === 'following' && followingNames?.length === 0;
  const loaderList = useCallback(
    (status: LoaderListStatus) => {
      if (followsNobody) {
        return (
          <LoaderState
            status={status}
            emptyIcon="👥"
            emptyTitle="You're not following anyone yet"
            emptyMessage="Posts from people you follow will show up here."
            action={
              <Button
                variant="contained"
                disableElevation
                onClick={() => navigate('/search/creators')}
              >
                Find people to follow
              </Button>
            }
          />
        );
      }
      return (
        <LoaderState
          status={status}
          emptyIcon="📭"
          emptyTitle="No posts yet"
          emptyMessage="Check back later for new content."
        />
      );
    },
    [followsNobody, navigate]
  );

  const onNewData = useCallback(
    (hasNewData: boolean, newResources: QortalMetadata[]) => {
      const token = ++prepareToken.current;
      if (!hasNewData || !newResources?.length) {
        showingNewPosts.current = false;
        setHasNewDataItem((current) => (current ? false : current));
        setNamesOfNewData((current) => (current.length ? [] : current));
        return;
      }

      const unseen = newResources.filter(
        (resource) =>
          resource?.identifier &&
          !preparedNewPostIds.current.has(resource.identifier)
      );
      const previewNames = newPostPreviewNames(unseen, userName, hiddenUsers);
      const candidates = unseen.filter(
        (resource) =>
          resource?.name && !isHiddenUser(resource.name, hiddenUsers)
      );
      if (!candidates.length) return;

      // Keep the pill hidden until those post bodies are cached and on the list.
      if (previewNames.length) setHasNewDataItem(false);
      const listName =
        feedFilter === 'following'
          ? LIST_POSTS_FEED_FOLLOWING_SUB
          : LIST_POSTS_FEED;
      void (async () => {
        const ready = await fetchReadyNewPosts(candidates);
        if (prepareToken.current !== token || !ready.length) return;
        for (const post of ready) {
          if (post.qortalMetadata.identifier) {
            preparedNewPostIds.current.add(post.qortalMetadata.identifier);
          }
        }
        // Rows from Core's search, which carry the size this type leaves optional.
        addNewResourcesRef.current(listName, ready as Resource[]);
        const readyNames = newPostPreviewNames(
          ready.map((post) => post.qortalMetadata),
          userName,
          hiddenUsers
        );
        if (!readyNames.length) return;
        // At the top of the feed the posts just went in on screen, so the
        // pill would only point at what is already there.
        if (
          activeRef.current &&
          !showingNewPosts.current &&
          homeFeedNewestPostInView(postsRef.current)
        ) {
          return;
        }
        if (!showingNewPosts.current) {
          showingNewPosts.current = true;
          // Bring the header back so the pill under it is seen. Not from a
          // covered feed, where it would pop the buttons up on another page.
          if (activeRef.current) revealScrollChrome();
        }
        setNamesOfNewData(readyNames);
        setHasNewDataItem(true);
      })();
    },
    [feedFilter, hiddenUsers, userName]
  );
  // Scrolling back up to the newest post shows the new ones, so the pill
  // goes. Only on Home: a covered feed shows nothing.
  useEffect(() => {
    if (!active || !hasNewDataItem) return;
    let frame = 0;
    const check = () => {
      frame = 0;
      if (!homeFeedNewestPostInView(postsRef.current)) return;
      showingNewPosts.current = false;
      setHasNewDataItem(false);
      setNamesOfNewData([]);
    };
    const onScroll = () => {
      if (!frame) frame = window.requestAnimationFrame(check);
    };
    document.addEventListener('scroll', onScroll, {
      capture: true,
      passive: true,
    });
    return () => {
      window.cancelAnimationFrame(frame);
      document.removeEventListener('scroll', onScroll, { capture: true });
    };
  }, [active, hasNewDataItem]);
  const newPostNames = namesOfNewData.filter(
    (name) => !isHiddenUser(name, hiddenUsers)
  );
  const search = useMemo((): QortalSearchParams => {
    return {
      service: 'DOCUMENT',
      limit: 20,
      reverse: true,
      identifier: '',
    };
  }, []);

  const intervalSearch = useMemo((): QortalSearchParams | null => {
    if (!searchPrefix) return null;
    return {
      identifier: searchPrefix,
      service: 'DOCUMENT',
      limit: 20,
      reverse: true,
      // names: followingNames,
      // exactMatchNames: true,
      prefix: true,
    };
  }, [searchPrefix]);

  const secondaryDataSources = useMemo((): any[] | undefined => {
    if (
      !followingNames ||
      !searchPrefix ||
      !replySearchPrefix ||
      !repostSearchPrefix ||
      !groupSources
    )
      return undefined;

    return buildHomeFeedSecondarySources({
      feed: feedFilter,
      postPrefix: searchPrefix,
      replyPrefix: replySearchPrefix,
      repostPrefix: repostSearchPrefix,
      followingNames,
      repliesToNameHash: viewerNameHash,
      groupSources,
    });
  }, [
    feedFilter,
    searchPrefix,
    replySearchPrefix,
    repostSearchPrefix,
    followingNames,
    viewerNameHash,
    groupSources,
  ]);

  const followingIntervalSearch = useMemo((): QortalSearchParams | null => {
    if (!searchPrefix || !followingNames) return null;
    const chunks = chunkFollowedNames(followingNames);
    if (chunks.length !== 1) return null;
    return followedPostNotificationSearch(searchPrefix, chunks[0]);
  }, [searchPrefix, followingNames]);

  const listItem = useCallback(
    (item: { qortalMetadata: QortalMetadata; data: any }, index: number) => {
      return (
        <FeedWindowSlot>
          <PostWrapper
            post={item}
            renderLater={index >= FIRST_SCREEN_POSTS}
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
            isPinned={pinnedPostIds.has(item.qortalMetadata.identifier)}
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
      pinnedPostIds,
    ]
  );

  // A word search shows in the feed's place, from everyone or from the
  // people followed, as the buttons beside it say.
  const searchWordsKey = wordSearch?.words.join(' ') ?? '';
  const wordSearches = useMemo(() => {
    if (!searchWordsKey || !searchPrefix || !replySearchPrefix) return null;
    return postWordSearches({
      feed: feedFilter,
      words: searchWordsKey.split(' '),
      postPrefix: searchPrefix,
      replyPrefix: replySearchPrefix,
      followingNames,
    });
  }, [
    feedFilter,
    followingNames,
    replySearchPrefix,
    searchPrefix,
    searchWordsKey,
  ]);
  const wordSearchSources = useMemo(
    () =>
      wordSearches?.slice(1).map((params, index) => ({
        priority: index + 1,
        params: params as QortalSearchParams,
      })),
    [wordSearches]
  );
  const searchListItem = useCallback(
    (item: { qortalMetadata: QortalMetadata; data: unknown }, index: number) =>
      // Search matched one word anywhere in the description: the post
      // shows if its words hold all of them.
      postMatchesWords(item.data, searchWordsKey.split(' '))
        ? listItem(item, index)
        : null,
    [listItem, searchWordsKey]
  );
  const searchLoaderList = useCallback(
    (status: LoaderListStatus) => (
      <LoaderState
        status={status}
        emptyIcon="🔍"
        emptyTitle={
          followsNobody
            ? "You're not following anyone yet"
            : feedFilter === 'following'
              ? 'No posts found from people you follow'
              : 'No posts found'
        }
        emptyMessage={
          followsNobody
            ? 'Switch to Everything to search every post.'
            : 'Search finds the words of posts and replies written since this update. Older posts turn up by their hashtags.'
        }
      />
    ),
    [feedFilter, followsNobody]
  );

  // Don't render feed until follows are loaded and search prefix is built
  if (
    !feedSourcesReady ||
    !secondaryDataSources ||
    !intervalSearch ||
    !searchPrefix ||
    !replySearchPrefix ||
    !repostSearchPrefix
  ) {
    return (
      <FeedContainer>
        <FeedTopBar active={active} revs={Boolean(brandLead)} bare={bareTop}>
          <TorqBrandMark lead={brandLead} />
        </FeedTopBar>
        <Box
          sx={{
            display: 'flex',
            justifyContent: 'center',
            alignItems: 'center',
            padding: 4,
          }}
        >
          <CircularProgress />
        </Box>
      </FeedContainer>
    );
  }

  return (
    <FeedContainer>
      <PullToRefresh
        enabled={phone && active}
        onRefresh={pullRefreshFeed}
        header={
          <FeedTopBar
            active={active}
            revs={Boolean(brandLead)}
            bare={bareTop}
            newPosts={{
              names: hasNewDataItem && !wordSearch ? newPostNames : NO_NAMES,
              onClick: () => {
                showingNewPosts.current = false;
                setHasNewDataItem(false);
                setNamesOfNewData([]);
                scrollFeedToTop();
              },
            }}
          >
            <BrandSlot>
              <TorqBrandMark lead={brandLead} />
            </BrandSlot>
          </FeedTopBar>
        }
      >
        {/* Each part of Home's top breaks on its own: the feed stays. */}
        {trendingEnabled ? (
          <RenderBoundary quiet>
            <TrendingBar onTrendClick={onHashtagClick} />
          </RenderBoundary>
        ) : null}
        {auth?.name && (
          <RenderBoundary label="The post box couldn’t be shown.">
            <NewPostInput
              onPost={onNewPost}
              userAvatar={userAvatar}
              userName={userName}
              // The Rev row above already shows your avatar, with its +.
              hideAvatar={Boolean(brandLead)}
              // With the Rev heads off, the + for a new Rev moves to your
              // avatar.
              newRevPlus={!revsHidden && !revTopBar && Boolean(auth?.name)}
              isPublishing={isPublishing}
              onFocusChange={onInputFocusChange}
            />
          </RenderBoundary>
        )}
        <FilterContainer ref={filterRef} data-testid="feed-filter">
          <FeedSearchField
            activeQuery={wordSearch?.query ?? ''}
            onSearch={runFeedSearch}
            onClear={clearFeedSearch}
            compact={narrowFilter}
            onOpenChange={setSearchOpen}
          />
          <FilterToggleSlot $hidden={narrowFilter && searchOpen}>
            <StyledToggleButtonGroup
              value={feedFilter}
              exclusive
              onChange={(_, newFilter) => {
                if (newFilter !== null) setFeedFilter(newFilter);
              }}
              aria-label="feed filter"
            >
              <StyledToggleButton value="all" aria-label="all posts">
                <PublicIcon />
                Everything
              </StyledToggleButton>
              <StyledToggleButton
                value="following"
                aria-label="following and subscriptions"
                disabled={!isAuthenticated}
              >
                <PeopleIcon />
                {subscriptionsEnabled ? 'Following & Subs' : 'Following'}
              </StyledToggleButton>
            </StyledToggleButtonGroup>
          </FilterToggleSlot>
        </FilterContainer>
        <PostsContainer ref={attachPosts} data-testid="feed-posts">
          <FeedPanelBody ref={feedBodyRef}>
            {wordSearch ? (
              wordSearches?.length ? (
                <ResourceListDisplay
                  key={postSearchListName(feedFilter, wordSearch.words)}
                  styles={{
                    gap: 20,
                  }}
                  retryAttempts={3}
                  listName={postSearchListName(feedFilter, wordSearch.words)}
                  direction="VERTICAL"
                  disableVirtualization
                  disablePagination
                  disableScrollTracker
                  returnType="JSON"
                  loaderList={searchLoaderList}
                  entityParams={undefined}
                  search={wordSearches[0] as QortalSearchParams}
                  listItem={searchListItem}
                  loaderItem={renderFeedLoaderItem}
                  filterDuplicateIdentifiers={FEED_FILTER_DUPLICATES}
                  secondaryDataSources={wordSearchSources}
                  onResults={onListResults}
                  ref={helperListMethodsRef}
                />
              ) : (
                searchLoaderList(followingNames ? 'NO_RESULTS' : 'LOADING')
              )
            ) : feedFilter === 'following' ? (
              <>
                <ResourceListDisplay
                  styles={{
                    gap: 20,
                  }}
                  retryAttempts={3}
                  listName={LIST_POSTS_FEED_FOLLOWING_SUB}
                  direction="VERTICAL"
                  disableVirtualization
                  disablePagination
                  disableScrollTracker
                  returnType="JSON"
                  loaderList={loaderList}
                  entityParams={undefined}
                  search={{
                    service: 'DOCUMENT',
                    limit: 20,
                    reverse: true,
                    identifier: 'placeholder-quitter',
                  }}
                  listItem={listItem}
                  loaderItem={renderFeedLoaderItem}
                  filterDuplicateIdentifiers={FEED_FILTER_DUPLICATES}
                  secondaryDataSources={secondaryDataSources}
                  searchNewData={
                    pollNewPosts && followingIntervalSearch
                      ? {
                          interval: isMobileGoClient() ? 40000 : 20000,
                          intervalSearch: followingIntervalSearch,
                        }
                      : undefined
                  }
                  onNewData={onNewData}
                  onResults={onListResults}
                  ref={helperListMethodsRef}
                />
              </>
            ) : !snapshotRead ? (
              loaderList('LOADING')
            ) : (
              <ResourceListDisplay
                styles={{
                  gap: 20,
                }}
                retryAttempts={3}
                listName={LIST_POSTS_FEED}
                direction="VERTICAL"
                disableVirtualization
                disablePagination
                disableScrollTracker
                returnType="JSON"
                loaderList={loaderList}
                entityParams={{
                  entityType: ENTITY_POST,
                  parentId: ENTITY_ROOT,
                }}
                search={search}
                listItem={listItem}
                loaderItem={renderFeedLoaderItem}
                filterDuplicateIdentifiers={FEED_FILTER_DUPLICATES}
                secondaryDataSources={secondaryDataSources}
                searchNewData={
                  pollNewPosts && intervalSearch
                    ? {
                        interval: isMobileGoClient() ? 40000 : 20000,
                        intervalSearch,
                      }
                    : undefined
                }
                onNewData={onNewData}
                onResults={onListResults}
                ref={helperListMethodsRef}
              />
            )}
          </FeedPanelBody>
        </PostsContainer>
      </PullToRefresh>
    </FeedContainer>
  );
}
