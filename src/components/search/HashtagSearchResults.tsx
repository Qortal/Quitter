import { styled } from '@mui/system';
import { useState, useEffect, useMemo, useCallback } from 'react';
import { useSearchParams } from 'react-router-dom';
import { Typography } from '@mui/material';
import TagIcon from '@mui/icons-material/Tag';
import { PostData } from '../Post';
import { PostWrapper } from '../PostWrapper';
import { FeedWindowSlot } from '../FeedWindowSlot';
import { ResourceListDisplay, LoaderListStatus, useGlobal, QortalSearchParams } from 'qapp-core';
import { LoaderState, renderFeedLoaderItem } from '../LoaderState';
import {
  ENTITY_POST,
  ENTITY_REPLY,
  ENTITY_REPLY_PRIVATE,
  ENTITY_REPOST,
  ENTITY_ROOT,
} from '../../constants/qdn';
import {
  hashtagDescriptionQuery,
  hashtagListName,
  hashtagToken,
} from '../../utils/hashtagSearch';
import { HashtagRevs } from './HashtagRevs';

/** Replies and reposts live in their own identifier families. */
const HASHTAG_FAMILIES = [ENTITY_REPLY, ENTITY_REPOST, ENTITY_REPLY_PRIVATE];

const ResultsContainer = styled('div')(({ theme }) => ({
  display: 'flex',
  flexDirection: 'column',
  gap: theme.spacing(2),
  overflowAnchor: 'auto', // CSS scroll anchoring to prevent jumps during content loading
}));

const EmptyState = styled('div')(({ theme }) => ({
  display: 'flex',
  flexDirection: 'column',
  alignItems: 'center',
  justifyContent: 'center',
  padding: theme.spacing(6),
  gap: theme.spacing(2),
  color: theme.palette.text.secondary,
}));

interface HashtagSearchResultsProps {
  onUserClick?: (userName: string) => void;
  onPostClick?: (postId: string, postName: string) => void;
  onLike?: (postId: string, isLiked: boolean) => void;
  onRetweet?: (postId: string, post?: PostData) => void;
  onReply?: (postId: string, postName: string) => void;
  onShare?: (postId: string, postName: string) => void;
  onEdit?: (postId: string, post: PostData) => void;
  onDelete?: (post: PostData) => void;
  onPin?: (postId: string, postName: string) => void;
  pinnedPostIds?: Set<string>;
  onFollow?: (userName: string) => void;
  onUnfollow?: (userName: string) => void;
}

export function HashtagSearchResults({
  onUserClick,
  onPostClick,
  onLike,
  onRetweet,
  onReply,
  onShare,
  onEdit,
  onDelete,
  onPin,
  pinnedPostIds = new Set(),
  onFollow,
  onUnfollow,
}: HashtagSearchResultsProps) {
  const [searchParams, setSearchParams] = useSearchParams();
  const { identifierOperations } = useGlobal();

  const [searchQuery, setSearchQuery] = useState('');
  const [familyPrefixes, setFamilyPrefixes] = useState<string[] | null>(null);

  // Initialize from URL params and trigger search immediately when query changes
  useEffect(() => {
    const query = searchParams.get('q') || '';
    setSearchQuery(query);
  }, [searchParams]);

  const buildSearchPrefix = identifierOperations?.buildSearchPrefix;
  useEffect(() => {
    let cancelled = false;
    if (!buildSearchPrefix) {
      setFamilyPrefixes([]);
      return;
    }

    void (async () => {
      try {
        const prefixes = await Promise.all(
          HASHTAG_FAMILIES.map((entity) => buildSearchPrefix(entity, ''))
        );
        if (!cancelled) {
          setFamilyPrefixes(prefixes.filter((prefix): prefix is string => !!prefix));
        }
      } catch (error) {
        console.error('Failed to build hashtag search prefixes:', error);
        if (!cancelled) setFamilyPrefixes([]);
      }
    })();

    return () => {
      cancelled = true;
    };
  }, [buildSearchPrefix]);

  const description = useMemo(
    () => (searchQuery.trim() ? hashtagDescriptionQuery(searchQuery) : null),
    [searchQuery]
  );

  // Root posts use entityParams. Replies and reposts are extra sources.
  // Leave prefix unset: prefix=true also requires the description to start
  // with the tag, which drops every hashtag after the first one.
  const hashtagSearch = useMemo((): QortalSearchParams | null => {
    if (!description) return null;

    return {
      service: 'DOCUMENT',
      identifier: '',
      description,
      limit: 20,
      reverse: true,
    } as QortalSearchParams;
  }, [description]);

  const secondaryDataSources = useMemo(() => {
    if (!description || !familyPrefixes?.length) return undefined;
    return familyPrefixes.map((identifier, index) => ({
      priority: index + 1,
      params: {
        service: 'DOCUMENT' as const,
        identifier,
        description,
        limit: 20,
        reverse: true as const,
      },
    }));
  }, [description, familyPrefixes]);

  // Loader for posts list
  const loaderList = useCallback((status: LoaderListStatus) => {
    return (
      <LoaderState
        status={status}
        emptyIcon="🔍"
        emptyTitle="No posts found"
        emptyMessage="No posts found with this hashtag"
      />
    );
  }, []);

  // Loader for individual post items
  // Handle hashtag click from posts in search results
  const handleHashtagClickInResults = useCallback(
    (hashtag: string) => {
      setSearchParams({ q: hashtag });
    },
    [setSearchParams]
  );

  // Render individual post item
  const listItem = useCallback(
    (item: { qortalMetadata: any; data: any }, _index: number) => {
      return (
        <FeedWindowSlot>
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
            onHashtagClick={handleHashtagClickInResults}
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
      onFollow,
      onUnfollow,
      pinnedPostIds,
      handleHashtagClickInResults,
    ]
  );

  if (!searchQuery) {
    return (
      <EmptyState>
        <TagIcon sx={{ fontSize: 64, opacity: 0.3 }} />
        <Typography variant="h6">Search for hashtags</Typography>
        <Typography variant="body2" color="text.secondary">
          Discover posts and Revs by hashtag
        </Typography>
      </EmptyState>
    );
  }

  if (!hashtagSearch || familyPrefixes === null) {
    return null;
  }

  return (
    <ResultsContainer>
      <HashtagRevs tag={hashtagToken(searchQuery)} />
      <ResourceListDisplay
        styles={{
          gap: 20,
        }}
        retryAttempts={3}
        listName={hashtagListName(searchQuery)}
        direction="VERTICAL"
        disableVirtualization
        disableScrollTracker
        disablePagination
        returnType="JSON"
        loaderList={loaderList}
        entityParams={{
          entityType: ENTITY_POST,
          parentId: ENTITY_ROOT,
        }}
        search={hashtagSearch}
        secondaryDataSources={secondaryDataSources}
        listItem={listItem}
        loaderItem={renderFeedLoaderItem}
        filterDuplicateIdentifiers={{
          enabled: true,
        }}
      />
    </ResultsContainer>
  );
}
