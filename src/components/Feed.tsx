import { styled } from '@mui/system';
import { headerFill } from '../styles/theme/theme';
import { PostData } from './Post';
import { PostWrapper } from './PostWrapper';
import { NewPostInput, PostContent } from './NewPostInput';
import { TrendingBar } from './TrendingBar';
import {
  EnumCollisionStrength,
  QortalMetadata,
  QortalSearchParams,
  ResourceListDisplay,
  useGlobal,
  LoaderListStatus,
} from 'qapp-core';
import {
  ENTITY_POST,
  ENTITY_REPLY,
  ENTITY_REPOST,
  ENTITY_ROOT,
  GROUP_PRIVATE,
  LIST_POSTS_FEED,
  LIST_POSTS_FEED_FOLLOWING_SUB,
} from '../constants/qdn';
import {
  useCallback,
  useMemo,
  useState,
  useEffect,
  useLayoutEffect,
  useRef,
} from 'react';
import {
  Box,
  CircularProgress,
  ToggleButtonGroup,
  ToggleButton,
} from '@mui/material';
import { LoaderState, LoaderItem } from './LoaderState';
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
import { pageScrollTop } from '../utils/pageScroll';
import {
  primeFeedCounts,
  searchResourcesOverHttp,
  type FeedCountItem,
} from '../utils/feedCounts';
import {
  scrollFeedToTop,
  shouldRefreshFeedAfterIdle,
  subscribeHomeFeedRefresh,
} from '../utils/homeFeedRefresh';
import { fetchReadyNewPosts } from '../utils/readyNewPosts';
import { TorqBrandMark } from './TorqBrandMark';
import { NewPostsNotice } from './NewPostsNotice';
import { useHideOnScroll } from '../hooks/useHideOnScroll';
import { useAtom, useAtomValue } from 'jotai';
import {
  groupOwnerPrimaryNamesAtom,
  isLoadingGroupOwnerNamesAtom,
  memberGroupsAtom,
  feedFilterPreferencesAtom,
} from '../state/global/profile';
import {
  hiddenUsersAtom,
  subscriptionsEnabledAtom,
  trendingEnabledAtom,
} from '../state/global/settings';
import { isHiddenUser } from '../utils/contentFilters';
import { newPostPreviewNames } from '../utils/hiddenFeed';

/** Feed cards rendered right away; later ones render a few at a time. */
const FIRST_SCREEN_POSTS = 4;

const FEED_FILTER_DUPLICATES = { enabled: true };

const FeedContainer = styled('div')(({ theme }) => ({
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

const FeedHeader = styled('div', {
  shouldForwardProp: (prop) => prop !== '$hidden',
})<{ $hidden?: boolean }>(({ theme, $hidden }) => ({
  position: 'sticky',
  top: 0,
  background: headerFill(theme),
  backdropFilter: 'blur(20px) saturate(180%)',
  WebkitBackdropFilter: 'blur(20px) saturate(180%)',
  borderBottom: `1px solid ${theme.palette.divider}`,
  zIndex: 10,
  boxShadow:
    theme.palette.mode === 'dark'
      ? '0 1px 0 rgba(255, 255, 255, 0.05), 0 2px 8px rgba(0, 0, 0, 0.3)'
      : '0 1px 0 rgba(0, 0, 0, 0.05), 0 2px 8px rgba(0, 0, 0, 0.08)',
  minHeight: '70px',
  transform: $hidden ? 'translateY(-110%)' : 'translateY(0)',
  transition: 'transform 0.22s ease',
  pointerEvents: $hidden ? 'none' : 'auto',
  // Mobile adjustments
  [theme.breakpoints.down('sm')]: {
    minHeight: '56px',
  },
}));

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
  },
}));

const BrandSlot = styled('div')({
  minWidth: 0,
  flex: '1 1 auto',
  display: 'flex',
  alignItems: 'center',
});

const FilterContainer = styled(Box)(({ theme }) => ({
  display: 'flex',
  justifyContent: 'center',
  padding: theme.spacing(1.5, 2.5),
  borderBottom: `1px solid ${theme.palette.divider}`,
  background: headerFill(theme, 'chromeSoft'),
  // Mobile adjustments
  [theme.breakpoints.down('sm')]: {
    padding: theme.spacing(1.25, 1.5),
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
    transition: 'all 0.2s ease-in-out',
    textTransform: 'none',
    fontWeight: 600,
    fontSize: '13px',
    color: theme.palette.text.secondary,
    '&:hover': {
      backgroundColor:
        theme.palette.mode === 'dark'
          ? 'rgba(255, 255, 255, 0.08)'
          : 'rgba(0, 0, 0, 0.05)',
    },
    '&.Mui-selected': {
      backgroundColor: theme.palette.mode === 'dark' ? '#ffffff' : '#1a1a1a',
      color: theme.palette.mode === 'dark' ? '#000000' : '#ffffff',
      fontWeight: 700,
      '&:hover': {
        backgroundColor: theme.palette.mode === 'dark' ? '#f0f0f0' : '#2a2a2a',
      },
    },
    // Mobile adjustments
    [theme.breakpoints.down('sm')]: {
      margin: theme.spacing(0.3),
      padding: theme.spacing(0.5, 1.25),
      fontSize: '11.5px',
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

const PostsContainer = styled('div')(({ theme }) => ({
  display: 'flex',
  flexDirection: 'column',
  padding: theme.spacing(2, 0),
  overflowAnchor: 'auto', // CSS scroll anchoring to prevent jumps during content loading
}));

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
  const [isLoadingGroupOwnerNames] = useAtom(isLoadingGroupOwnerNamesAtom);
  const [feedFilterPreferences, setFeedFilterPreferences] = useAtom(
    feedFilterPreferencesAtom
  );
  const { identifierOperations, auth, lists } = useGlobal();
  const trendingEnabled = useAtomValue(trendingEnabledAtom);
  const subscriptionsEnabled = useAtomValue(subscriptionsEnabledAtom);
  const hiddenUsers = useAtomValue(hiddenUsersAtom);
  const [newPostsReveal, setNewPostsReveal] = useState(0);
  const [pageVisible, setPageVisible] = useState(
    () => typeof document === 'undefined' || !document.hidden
  );
  const showingNewPosts = useRef(false);
  const headerHidden = useHideOnScroll(48, 6, newPostsReveal);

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

  // Update local state when saved preference changes or authentication status changes
  useEffect(() => {
    if (!isAuthenticated) {
      setFeedFilterState('all');
    } else {
      setFeedFilterState(savedFilter);
    }
  }, [savedFilter, isAuthenticated]);

  // Wrapper function to update both local state and persistent storage
  const setFeedFilter = useCallback(
    (newFilter: 'all' | 'following') => {
      // Don't allow changing to 'following' if not authenticated
      if (!isAuthenticated && newFilter === 'following') return;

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

  // Likes, reposts and replies for all loaded posts in three searches.
  // Started before the cards look for their own counts, which then wait for it.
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
      // A finished page or refresh can leave the screen short of posts.
      window.setTimeout(() => loadAheadRef.current?.check(), 0);
    },
    []
  );

  useEffect(() => {
    return subscribeHomeFeedRefresh(() => {
      // Refetch without clearing rows. The list keeps posts already fetched.
      helperListMethodsRef.current?.resetSearch();
      showingNewPosts.current = false;
      preparedNewPostIds.current.clear();
      prepareToken.current += 1;
      setHasNewDataItem(false);
      setNamesOfNewData([]);
    });
  }, []);
  const fetchFollowedNames = useFollowedNamesDB();
  const [groupSearchPrefix, setGroupSearchPrefix] = useState<string | null>(
    null
  );
  const [followingNames, setFollowingNames] = useState<string[] | null>(null);
  const [feedSourcesReady, setFeedSourcesReady] = useState(false);
  // Access group owner primary names on the fly without dependency
  const groupOwnerNames = useAtomValue(groupOwnerPrimaryNamesAtom);
  const [primaryNamesGroup, setPrimaryNamesGroup] = useState<string[] | null>(
    null
  );
  const memberGroups = useAtomValue(memberGroupsAtom);

  const [groupSearchPrefixes, setGroupSearchPrefixes] = useState<
    string[] | null
  >(null);
  // Get up to 3 random followed users to display avatars
  // const displayAvatars = useMemo(() => {
  //   if (followedUsers.length === 0) return [];
  //   const shuffled = [...followedUsers].sort(() => 0.5 - Math.random());
  //   return shuffled.slice(0, 3);
  // }, [followedUsers]);

  // Build the search prefix for the secondary data source
  useEffect(() => {
    if (isLoadingGroupOwnerNames) return;
    if (!identifierOperations) return;
    if (subscriptionsEnabled && memberGroups === null) return;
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
        if (!subscriptionsEnabled) {
          setGroupSearchPrefix(null);
          setPrimaryNamesGroup([]);
          setGroupSearchPrefixes([]);
          setFeedSourcesReady(true);
          return;
        }

        const groupPrefix = await identifierOperations.buildSearchPrefix(
          null,
          '',
          GROUP_PRIVATE
        );
        if (cancelled) return;

        setGroupSearchPrefix(groupPrefix);
        setPrimaryNamesGroup(groupOwnerNames || []);

        const groupIds = Array.from(memberGroups?.keys() || []);
        if (groupIds.length > 0) {
          const groupSearchPrefixesResponses = await Promise.all(
            groupIds.map(async (groupId) => {
              return await identifierOperations.buildSearchPrefix(
                groupId.toString(),
                '',
                GROUP_PRIVATE
              );
            })
          );
          if (cancelled) return;
          setGroupSearchPrefixes(groupSearchPrefixesResponses);
        } else {
          setGroupSearchPrefixes([]);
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
  }, [
    fetchFollowedNames,
    groupOwnerNames,
    identifierOperations,
    isLoadingGroupOwnerNames,
    auth?.name,
    memberGroups,
    subscriptionsEnabled,
  ]);

  const loaderItem = useCallback((status?: string) => {
    return <LoaderItem status={status} />;
  }, []);

  const loaderList = useCallback((status: LoaderListStatus) => {
    return (
      <LoaderState
        status={status}
        emptyIcon="📭"
        emptyTitle="No posts yet"
        emptyMessage="Check back later for new content."
      />
    );
  }, []);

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
        addNewResourcesRef.current(listName, ready);
        const readyNames = newPostPreviewNames(
          ready.map((post) => post.qortalMetadata),
          userName,
          hiddenUsers
        );
        if (!readyNames.length) return;
        if (!showingNewPosts.current) {
          showingNewPosts.current = true;
          setNewPostsReveal((current) => current + 1);
        }
        setNamesOfNewData(readyNames);
        setHasNewDataItem(true);
      })();
    },
    [feedFilter, hiddenUsers, userName]
  );
  const newPostNames = namesOfNewData.filter(
    (name) => !isHiddenUser(name, hiddenUsers)
  );
  const [noticeTop, setNoticeTop] = useState(12);
  useLayoutEffect(() => {
    if (!hasNewDataItem) return;
    const place = () => {
      if (headerHidden) {
        setNoticeTop(12);
        return;
      }
      const filter = document.querySelector('[data-testid="feed-filter"]');
      const header = document.querySelector('[data-testid="feed-top-panel"]');
      const anchor = filter || header;
      const bottom = anchor ? anchor.getBoundingClientRect().bottom : 56;
      setNoticeTop((current) => {
        const next = Math.max(12, Math.round(bottom + 10));
        return current === next ? current : next;
      });
    };
    place();
    const observer = new ResizeObserver(place);
    const filter = document.querySelector('[data-testid="feed-filter"]');
    const header = document.querySelector('[data-testid="feed-top-panel"]');
    if (filter) observer.observe(filter);
    if (header) observer.observe(header);
    return () => observer.disconnect();
  }, [hasNewDataItem, headerHidden]);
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
      (subscriptionsEnabled && (!primaryNamesGroup || !groupSearchPrefix))
    )
      return undefined;

    return buildHomeFeedSecondarySources({
      feed: feedFilter,
      postPrefix: searchPrefix,
      replyPrefix: replySearchPrefix,
      repostPrefix: repostSearchPrefix,
      followingNames,
      repliesToNameHash: viewerNameHash,
      groupPrefixes: groupSearchPrefixes || [],
      groupNames: primaryNamesGroup || [],
    });
  }, [
    feedFilter,
    searchPrefix,
    replySearchPrefix,
    repostSearchPrefix,
    followingNames,
    viewerNameHash,
    groupSearchPrefix,
    primaryNamesGroup,
    groupSearchPrefixes,
    subscriptionsEnabled,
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

  // Don't render feed until follows are loaded and search prefix is built
  if (
    !feedSourcesReady ||
    !secondaryDataSources ||
    !intervalSearch ||
    !searchPrefix ||
    !replySearchPrefix ||
    (subscriptionsEnabled && !groupSearchPrefix) ||
    !repostSearchPrefix
  ) {
    return (
      <FeedContainer>
        <FeedHeader
          $hidden={headerHidden}
          data-testid="feed-top-panel"
          data-hidden={headerHidden}
        >
          <FeedHeaderTitle>
            <TorqBrandMark />
          </FeedHeaderTitle>
        </FeedHeader>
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
      <FeedHeader
        $hidden={headerHidden}
        data-testid="feed-top-panel"
        data-hidden={headerHidden}
      >
        <FeedHeaderTitle>
          <BrandSlot>
            <TorqBrandMark />
          </BrandSlot>
          {hasNewDataItem && newPostNames.length > 0 ? (
            <NewPostsNotice
              names={newPostNames}
              top={noticeTop}
              onClick={() => {
                showingNewPosts.current = false;
                setHasNewDataItem(false);
                setNamesOfNewData([]);
                scrollFeedToTop();
              }}
            />
          ) : null}
        </FeedHeaderTitle>
      </FeedHeader>
      {trendingEnabled ? <TrendingBar onTrendClick={onHashtagClick} /> : null}
      {auth?.name && (
        <NewPostInput
          onPost={onNewPost}
          userAvatar={userAvatar}
          userName={userName}
          isPublishing={isPublishing}
          onFocusChange={onInputFocusChange}
        />
      )}
      <FilterContainer data-testid="feed-filter">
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
      </FilterContainer>
      <PostsContainer ref={postsRef}>
        {feedFilter === 'following' ? (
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
              loaderItem={loaderItem}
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
            loaderItem={loaderItem}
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
      </PostsContainer>
    </FeedContainer>
  );
}
