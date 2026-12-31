import { useEffect, useRef, useState } from 'react';
import { Button, CircularProgress, Typography } from '@mui/material';
import { styled } from '@mui/system';
import { QortalMetadata } from 'qapp-core';
import { useLikedPosts } from '../hooks/useLikedPosts';
import { fetchPost, type Post } from '../utils/postQdn';
import type { LikedPostRef } from '../utils/likedPosts';
import { LoaderState } from './LoaderState';
import type { PostData } from './Post';
import { PostWrapper } from './PostWrapper';

const LIKED_PAGE_SIZE = 20;

const Status = styled('div')(({ theme }) => ({
  display: 'flex',
  flexDirection: 'column',
  alignItems: 'center',
  justifyContent: 'center',
  gap: theme.spacing(1.5),
  padding: theme.spacing(6, 2),
  textAlign: 'center',
}));

const List = styled('div')({
  display: 'flex',
  flexDirection: 'column',
  gap: 20,
});

const More = styled('div')(({ theme }) => ({
  display: 'flex',
  justifyContent: 'center',
  padding: theme.spacing(1, 2, 2),
}));

interface ProfileLikesProps {
  userName: string;
  ignoreHiddenUserFilter?: boolean;
  onLike?: (postId: string, isLiked: boolean) => void;
  onRetweet?: (postId: string, post: PostData) => void;
  onReply?: (postId: string, postName: string) => void;
  onShare?: (postId: string, postName: string) => void;
  onEdit?: (postId: string, post: PostData) => void;
  onDelete?: (post: PostData) => void;
  onPin?: (postId: string, postName: string) => void;
  onClick?: (postId: string, postName: string) => void;
  onUserClick?: (userName: string) => void;
  onHashtagClick?: (hashtag: string) => void;
  onFollow?: (userName: string) => void;
  onUnfollow?: (userName: string) => void;
}

function postData(ref: LikedPostRef, data: Post): PostData {
  return {
    data,
    qortalMetadata: {
      name: ref.name,
      identifier: ref.identifier,
      service: 'DOCUMENT',
      created: data.timestamp || ref.likedAt,
    } as QortalMetadata,
  };
}

export function ProfileLikes({
  userName,
  ignoreHiddenUserFilter = false,
  onLike,
  onRetweet,
  onReply,
  onShare,
  onEdit,
  onDelete,
  onPin,
  onClick,
  onUserClick,
  onHashtagClick,
  onFollow,
  onUnfollow,
}: ProfileLikesProps) {
  const { posts, isLoading, error } = useLikedPosts(userName);
  const [visibleCount, setVisibleCount] = useState(LIKED_PAGE_SIZE);
  const [loaded, setLoaded] = useState<PostData[]>([]);
  const [loadingBodies, setLoadingBodies] = useState(false);
  const [settled, setSettled] = useState(false);
  const [loadedUser, setLoadedUser] = useState(userName);
  const cache = useRef(new Map<string, PostData | null>());

  if (loadedUser !== userName) {
    setLoadedUser(userName);
    setLoaded([]);
    setSettled(false);
    setVisibleCount(LIKED_PAGE_SIZE);
    cache.current.clear();
  }

  useEffect(() => {
    let cancelled = false;
    const slice = posts.slice(0, visibleCount);
    if (slice.length === 0) {
      setLoaded((current) => (current.length === 0 ? current : []));
      setLoadingBodies(false);
      setSettled(true);
      return;
    }

    const load = async () => {
      setLoadingBodies(true);
      setSettled(false);
      const missing = slice.filter(
        (ref) => !cache.current.has(`${ref.name}\n${ref.identifier}`)
      );
      for (let index = 0; index < missing.length; index += 4) {
        const chunk = missing.slice(index, index + 4);
        await Promise.all(
          chunk.map(async (ref) => {
            const key = `${ref.name}\n${ref.identifier}`;
            const data = await fetchPost(ref.name, ref.identifier);
            cache.current.set(key, data ? postData(ref, data) : null);
          })
        );
        if (cancelled) return;
      }
      if (cancelled) return;
      setLoaded(
        slice.flatMap((ref) => {
          const data = cache.current.get(`${ref.name}\n${ref.identifier}`);
          return data ? [data] : [];
        })
      );
      setLoadingBodies(false);
      setSettled(true);
    };

    void load();
    return () => {
      cancelled = true;
    };
  }, [posts, visibleCount]);

  if (
    isLoading ||
    (posts.length > 0 && loaded.length === 0 && !settled && !error)
  ) {
    return (
      <Status data-testid="profile-likes-loading">
        <CircularProgress size={28} />
        <Typography variant="body2" color="text.secondary">
          Finding liked posts…
        </Typography>
      </Status>
    );
  }

  if (error && loaded.length === 0) {
    return (
      <Status data-testid="profile-likes-error">
        <Typography variant="body1" color="text.secondary">
          {error}
        </Typography>
      </Status>
    );
  }

  if (settled && !loadingBodies && posts.length > 0 && loaded.length === 0) {
    return (
      <Status data-testid="profile-likes-error">
        <Typography variant="body1" color="text.secondary">
          Couldn't open these liked posts.
        </Typography>
      </Status>
    );
  }

  if (posts.length === 0) {
    return (
      <div data-testid="profile-likes-empty">
        <LoaderState
          status="NO_RESULTS"
          emptyIcon="💙"
          emptyTitle="No likes yet"
          emptyMessage={`${userName} hasn't liked any posts yet.`}
        />
      </div>
    );
  }

  return (
    <div data-testid="profile-likes">
      <List data-testid="profile-like-list">
        {loaded.map((post) => (
          <div key={post.qortalMetadata.identifier} data-testid="profile-like-row">
            <PostWrapper
              post={post}
              ignoreHiddenUserFilter={ignoreHiddenUserFilter}
              onLike={onLike}
              onRetweet={onRetweet}
              onReply={onReply}
              onShare={onShare}
              onEdit={onEdit}
              onDelete={onDelete}
              onPin={onPin}
              onClick={onClick}
              onUserClick={onUserClick}
              onHashtagClick={onHashtagClick}
              onFollow={onFollow}
              onUnfollow={onUnfollow}
            />
          </div>
        ))}
      </List>
      {!loadingBodies && posts.length > visibleCount ? (
        <More>
          <Button
            variant="text"
            onClick={() =>
              setVisibleCount((count) => count + LIKED_PAGE_SIZE)
            }
          >
            Show more
          </Button>
        </More>
      ) : null}
    </div>
  );
}
