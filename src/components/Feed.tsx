import { styled } from '@mui/system';
import { headerFill } from '../styles/theme/theme';
import { PostData } from './Post';
import { PostWrapper } from './PostWrapper';
import { NewPostInput, PostContent } from './NewPostInput';
import { TrendingBar } from './TrendingBar';
import {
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
  DISABLE_SUBSCRIPTIONS,
  GROUP_PRIVATE,
  LIST_POSTS_FEED,
  LIST_POSTS_FEED_FOLLOWING_SUB,
} from '../constants/qdn';
import { useCallback, useMemo, useState, useEffect, useRef } from 'react';
import {
  Box,
  CircularProgress,
  ButtonBase,
  Typography,
  Avatar,
  ToggleButtonGroup,
  ToggleButton,
} from '@mui/material';
import { LoaderState, LoaderItem } from './LoaderState';
import ArrowDownwardIcon from '@mui/icons-material/ArrowDownward';
import PublicIcon from '@mui/icons-material/Public';
import PeopleIcon from '@mui/icons-material/People';
import { useFollowedNamesDB } from '../hooks/useFollowingListDB';
import { TorqBrandMark } from './TorqBrandMark';
import { useHideOnScroll } from '../hooks/useHideOnScroll';
import { useAtom, useAtomValue } from 'jotai';
import {
  groupOwnerPrimaryNamesAtom,
  isLoadingGroupOwnerNamesAtom,
  memberGroupsAtom,
  feedFilterPreferencesAtom,
} from '../state/global/profile';
import { trendingEnabledAtom } from '../state/global/settings';

const FeedContainer = styled('div')(({ theme }) => ({
  width: '100%',
  maxWidth: '650px',
  margin: '0 auto',
  minHeight: '100vh',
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

const AvatarGroup = styled(Box)({
  display: 'flex',
  alignItems: 'center',
  marginRight: '4px',
});

const StyledAvatar = styled(Avatar)(({ theme }) => ({
  width: 22,
  height: 22,
  border: `2px solid ${theme.palette.primary.main}`,
  marginLeft: '-6px',
  fontSize: '10px',
  '&:first-of-type': {
    marginLeft: 0,
  },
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
}: FeedProps) {
  const [isLoadingGroupOwnerNames] = useAtom(isLoadingGroupOwnerNamesAtom);
  const [feedFilterPreferences, setFeedFilterPreferences] = useAtom(
    feedFilterPreferencesAtom
  );
  const [isLoadingChangeFeedType, setisLoadingChangeFeedType] = useState(false);
  const { identifierOperations, auth } = useGlobal();
  const trendingEnabled = useAtomValue(trendingEnabledAtom);
  const headerHidden = useHideOnScroll();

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
  const [hasNewDataItem, setHasNewDataItem] = useState(false);
  const helperListMethodsRef = useRef<any>(null);
  const [namesOfNewData, setNamesOfNewData] = useState<string[]>([]);
  const fetchFollowedNames = useFollowedNamesDB();
  const [groupSearchPrefix, setGroupSearchPrefix] = useState<string | null>(
    null
  );
  const [followingNames, setFollowingNames] = useState<string[] | null>(null);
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
    const buildPrefix = async () => {
      if (!identifierOperations) return;
      if (!DISABLE_SUBSCRIPTIONS && memberGroups === null) return;

      try {
        const followedNames = await fetchFollowedNames();
        setFollowingNames(followedNames);
        const prefix = await identifierOperations.buildSearchPrefix(
          ENTITY_POST,
          ENTITY_ROOT
        );
        setSearchPrefix(prefix);

        const replyPrefix = await identifierOperations.buildSearchPrefix(
          ENTITY_REPLY,
          ''
        );
        setReplySearchPrefix(replyPrefix);

        const repostPrefix = await identifierOperations.buildSearchPrefix(
          ENTITY_REPOST,
          ''
        );
        setRepostSearchPrefix(repostPrefix);
        if (DISABLE_SUBSCRIPTIONS) {
          setGroupSearchPrefix(null);
          setPrimaryNamesGroup([]);
          setGroupSearchPrefixes([]);
          return;
        }

        const groupPrefix = await identifierOperations.buildSearchPrefix(
          null,
          '',
          GROUP_PRIVATE
        );

        setGroupSearchPrefix(groupPrefix);
        setPrimaryNamesGroup(groupOwnerNames);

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
          setGroupSearchPrefixes(groupSearchPrefixesResponses);
        }
      } catch (error) {
        console.error('Failed to build search prefix:', error);
      }
    };

    buildPrefix();
  }, [
    fetchFollowedNames,
    groupOwnerNames,
    identifierOperations,
    isLoadingGroupOwnerNames,
    memberGroups,
  ]);

  const loaderItem = useCallback(() => {
    return <LoaderItem />;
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
      if (!hasNewData || !newResources?.length) {
        setHasNewDataItem(false);
        setNamesOfNewData([]);
        return;
      }

      // Filter out resources from my own name
      const filteredByName = newResources.filter(
        (resource) => resource.name !== userName
      );
      // Filter out duplicate identifiers
      const seenIdentifiers = new Set<string>();
      const uniqueResources = filteredByName.filter((resource) => {
        if (seenIdentifiers.has(resource.identifier)) {
          return false;
        }
        seenIdentifiers.add(resource.identifier);
        return true;
      });
      // Only update state if we have 5 or more unique resources
      if (uniqueResources.length >= 1) {
        setNamesOfNewData(
          uniqueResources.map((resource: QortalMetadata) => resource.name)
        );
        setHasNewDataItem(true);
      }
    },
    [userName]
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
    // if (
    //   !followingNames ||
    //   followingNames?.length === 0 ||
    //   !replySearchPrefix ||
    //   !repostSearchPrefix
    // )
    //   return undefined;

    if (
      !followingNames ||
      !replySearchPrefix ||
      !repostSearchPrefix ||
      (!DISABLE_SUBSCRIPTIONS && (!primaryNamesGroup || !groupSearchPrefix))
    )
      return undefined;

    let dataSources = [];

    if (followingNames?.length > 0) {
      dataSources.push({
        params: {
          service: 'DOCUMENT' as const,
          identifier: replySearchPrefix,
          names: followingNames,
          exactMatchNames: true,
          reverse: true,
          prefix: true,
        },
      });
    }
    if (followingNames?.length > 0) {
      dataSources.push({
        params: {
          service: 'DOCUMENT' as const,
          identifier: repostSearchPrefix,
          names: followingNames,
          exactMatchNames: true,
          reverse: true,
          prefix: true,
        },
      });
    }
    if (
      primaryNamesGroup?.length > 0 &&
      groupSearchPrefixes &&
      groupSearchPrefixes?.length > 0
    ) {
      dataSources.push(
        ...groupSearchPrefixes.map((prefix) => ({
          params: {
            service: 'DOCUMENT' as const,
            identifier: prefix,
            names: primaryNamesGroup,
            exactMatchNames: true,
            reverse: true,
            prefix: true,
          },
        }))
      );
    }
    return dataSources;
  }, [
    replySearchPrefix,
    repostSearchPrefix,
    followingNames,
    groupSearchPrefix,
    primaryNamesGroup,
    groupSearchPrefixes,
  ]);

  const listItem = useCallback(
    (item: { qortalMetadata: QortalMetadata; data: any }, _index: number) => {
      return (
        <PostWrapper
          post={item}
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
    !intervalSearch ||
    !searchPrefix ||
    !replySearchPrefix ||
    (!DISABLE_SUBSCRIPTIONS && !groupSearchPrefix) ||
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
          <TorqBrandMark />
          {/* New posts available button - right side of header */}
          {hasNewDataItem && (
            <ButtonBase
              onClick={() => {
                helperListMethodsRef?.current?.resetSearch();
                setFeedFilter('all');
              }}
              sx={{
                marginLeft: 'auto',
                borderRadius: '9999px',
                overflow: 'hidden',
                transition: 'transform 0.2s ease-in-out',
                '&:hover': {
                  transform: 'scale(1.05)',
                },
              }}
            >
              <Box
                sx={{
                  padding: '6px 12px',
                  display: 'flex',
                  alignItems: 'center',
                  gap: 0.75,
                  borderRadius: '9999px',
                  background: 'primary.main',
                  color: 'primary.contrastText',
                  boxShadow: (theme) =>
                    `0 2px 8px ${theme.palette.primary.main}66`,
                }}
              >
                {namesOfNewData.length > 0 && (
                  <AvatarGroup>
                    {namesOfNewData.slice(0, 3).map((user, index) => (
                      <StyledAvatar
                        key={user}
                        src={`/arbitrary/THUMBNAIL/${user}/qortal_avatar?apiVersion=2`}
                        alt={user}
                        sx={{
                          zIndex: 3 - index,
                        }}
                      >
                        {user?.charAt(0).toUpperCase()}
                      </StyledAvatar>
                    ))}
                  </AvatarGroup>
                )}
                <ArrowDownwardIcon
                  fontSize="small"
                  sx={{
                    color: '#ffffff',
                    fontSize: '16px',
                  }}
                />
                <Typography
                  variant="body2"
                  fontWeight={600}
                  sx={{
                    color: '#ffffff',
                    fontSize: '13px',
                  }}
                >
                  New posts
                </Typography>
              </Box>
            </ButtonBase>
          )}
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
      <FilterContainer>
        <StyledToggleButtonGroup
          value={feedFilter}
          exclusive
          onChange={async (_, newFilter) => {
            if (newFilter !== null) {
              setisLoadingChangeFeedType(true);
              setFeedFilter(newFilter);
              await new Promise((resolve) => setTimeout(resolve, 1000));
              setisLoadingChangeFeedType(false);
            }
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
            {DISABLE_SUBSCRIPTIONS ? 'Following' : 'Following & Subs'}
          </StyledToggleButton>
        </StyledToggleButtonGroup>
      </FilterContainer>
      <PostsContainer>
        {isLoadingChangeFeedType ? (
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
              filterDuplicateIdentifiers={{
                enabled: true,
              }}
              secondaryDataSources={secondaryDataSources}
              searchNewData={undefined}
              onNewData={onNewData}
              ref={helperListMethodsRef}
              isLoading={isLoadingChangeFeedType}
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
            returnType="JSON"
            loaderList={loaderList}
            entityParams={{
              entityType: ENTITY_POST,
              parentId: ENTITY_ROOT,
            }}
            search={search}
            listItem={listItem}
            loaderItem={loaderItem}
            filterDuplicateIdentifiers={{
              enabled: true,
            }}
            secondaryDataSources={secondaryDataSources}
            searchNewData={
              intervalSearch
                ? {
                    interval: 10000,
                    intervalSearch,
                  }
                : undefined
            }
            onNewData={onNewData}
            ref={helperListMethodsRef}
            isLoading={isLoadingChangeFeedType}
          />
        )}
      </PostsContainer>
    </FeedContainer>
  );
}
