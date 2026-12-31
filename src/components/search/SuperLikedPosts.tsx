import { useCallback, useEffect, useRef, useState } from 'react';
import { Box, Button, CircularProgress, Typography } from '@mui/material';
import { alpha, styled } from '@mui/material/styles';
import AutoAwesomeRoundedIcon from '@mui/icons-material/AutoAwesomeRounded';
import type { QortalMetadata } from 'qapp-core';
import { fetchPost, type Post } from '../../utils/postQdn';
import {
  orderSuperLikedPosts,
  parseSuperLikeRow,
  primeSuperLikeRows,
  searchSuperLikeRows,
  superLikePrefix,
  verifySuperLikes,
  type SuperLikedPost,
  type SuperLikeRecord,
  type SuperLikeRow,
} from '../../utils/superLikes';
import { useSuperLikeHash } from '../../hooks/useSuperLikes';
import { mapPool } from '../../hooks/replyThread';
import type { PostData } from '../Post';
import { PostWrapper } from '../PostWrapper';
import { SUPER_GOLD, superGoldText } from '../superlikes/superLikeStyle';

/** SuperLikes read per page, newest first. */
const PAGE = 100;
/** How long the posts' own SuperLike searches may use what this page found. */
const PRIME_MS = 3 * 60 * 1000;

const List = styled('div')({
  display: 'flex',
  flexDirection: 'column',
  gap: 20,
});

const Status = styled('div')(({ theme }) => ({
  display: 'flex',
  flexDirection: 'column',
  alignItems: 'center',
  justifyContent: 'center',
  gap: theme.spacing(1.5),
  padding: theme.spacing(6, 2),
  textAlign: 'center',
}));

const EmptyMark = styled('div')(({ theme }) => ({
  width: 96,
  height: 96,
  borderRadius: '50%',
  display: 'flex',
  alignItems: 'center',
  justifyContent: 'center',
  color: superGoldText(theme),
  background: `radial-gradient(circle at 35% 30%, ${alpha(SUPER_GOLD, 0.28)}, ${alpha(SUPER_GOLD, 0.06)} 70%)`,
  border: `1.5px solid ${alpha(SUPER_GOLD, 0.4)}`,
}));

function postData(ref: SuperLikedPost, data: Post): PostData {
  return {
    data,
    qortalMetadata: {
      name: ref.author,
      identifier: ref.postId,
      service: 'DOCUMENT',
      created: data.timestamp || ref.latest,
    } as QortalMetadata,
  };
}

interface SuperLikedPostsProps {
  onUserClick?: (userName: string) => void;
  onPostClick?: (postId: string, postName: string) => void;
  onLike?: (postId: string, isLiked: boolean) => void;
  onRetweet?: (postId: string, post?: PostData) => void;
  onReply?: (postId: string, postName: string) => void;
  onShare?: (postId: string, postName: string) => void;
  onEdit?: (postId: string, post: PostData) => void;
  onDelete?: (post: PostData) => void;
  onPin?: (postId: string, postName: string) => void;
  onHashtagClick?: (hashtag: string) => void;
  onFollow?: (userName: string) => void;
  onUnfollow?: (userName: string) => void;
}

/**
 * Discover's SuperLiked tab: posts and replies people sent QORT to, the most
 * recently SuperLiked first. Only SuperLikes whose payments check out count.
 */
export function SuperLikedPosts({
  onUserClick,
  onPostClick,
  onLike,
  onRetweet,
  onReply,
  onShare,
  onEdit,
  onDelete,
  onPin,
  onHashtagClick,
  onFollow,
  onUnfollow,
}: SuperLikedPostsProps) {
  const hash = useSuperLikeHash();
  const [posts, setPosts] = useState<PostData[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [hasMore, setHasMore] = useState(false);
  const state = useRef({
    rows: [] as SuperLikeRow[],
    records: [] as SuperLikeRecord[],
    before: undefined as number | undefined,
    bodies: new Map<string, PostData | null>(),
    alive: true,
    busy: false,
    started: false,
  });

  useEffect(() => {
    const current = state.current;
    current.alive = true;
    return () => {
      current.alive = false;
    };
  }, []);

  const loadPage = useCallback(async () => {
    const current = state.current;
    if (!hash || current.busy) return;
    current.busy = true;
    setLoading(true);
    setError('');
    try {
      const prefix = await superLikePrefix(hash);
      if (!prefix) throw new Error('Could not find SuperLikes.');
      const params: Record<string, string> = {
        identifier: prefix,
        limit: String(PAGE),
      };
      if (current.before) params.before = String(current.before);
      const rows = await searchSuperLikeRows(params);
      const full = rows.length >= PAGE;
      const oldest = rows.reduce(
        (min, row) => Math.min(min, row.created || Infinity),
        Infinity
      );
      current.rows = [...current.rows, ...rows];
      if (Number.isFinite(oldest)) current.before = oldest;

      const parsed = rows
        .map(parseSuperLikeRow)
        .filter((record): record is SuperLikeRecord => Boolean(record));
      const verified = await verifySuperLikes(parsed);
      current.records = [...current.records, ...verified];
      const order = orderSuperLikedPosts(current.records);

      const missing = order.filter(
        (ref) => !current.bodies.has(`${ref.author}\n${ref.postId}`)
      );
      await mapPool(missing, 4, async (ref) => {
        const data = await fetchPost(ref.author, ref.postId);
        current.bodies.set(
          `${ref.author}\n${ref.postId}`,
          data ? postData(ref, data) : null
        );
      });
      if (!current.alive) return;

      // Every SuperLike made since the oldest one read is here, so a post
      // newer than that needn't search for its own.
      const coveredFrom = full ? (current.before ?? Infinity) : 0;
      const expires = Date.now() + PRIME_MS;
      const shown: PostData[] = [];
      for (const ref of order) {
        const post = current.bodies.get(`${ref.author}\n${ref.postId}`);
        if (!post) continue;
        const created = post.qortalMetadata.created || 0;
        if (created >= coveredFrom) {
          primeSuperLikeRows(
            ref.postId,
            current.rows.filter((row) =>
              row.metadata?.description?.includes(`~p${ref.postId}~`)
            ),
            expires
          );
        }
        shown.push(post);
      }
      setPosts(shown);
      setHasMore(full);
    } catch (caught) {
      console.error('Error loading SuperLiked posts:', caught);
      if (current.alive) setError("Couldn't load SuperLiked posts.");
    } finally {
      current.busy = false;
      if (current.alive) setLoading(false);
    }
  }, [hash]);

  useEffect(() => {
    // Once: each later page comes from Show more.
    if (!hash || state.current.started) return;
    state.current.started = true;
    void loadPage();
  }, [hash, loadPage]);

  if (loading && posts.length === 0) {
    return (
      <Status data-testid="superliked-loading">
        <CircularProgress size={28} sx={{ color: SUPER_GOLD }} />
        <Typography variant="body2" color="text.secondary">
          Finding SuperLiked posts…
        </Typography>
      </Status>
    );
  }

  if (error && posts.length === 0) {
    return (
      <Status data-testid="superliked-error">
        <Typography color="text.secondary">{error}</Typography>
        <Button onClick={() => void loadPage()}>Try again</Button>
      </Status>
    );
  }

  if (posts.length === 0) {
    return (
      <Status data-testid="superliked-empty">
        <EmptyMark>
          <AutoAwesomeRoundedIcon sx={{ fontSize: 44 }} />
        </EmptyMark>
        <Typography variant="h6" sx={{ fontWeight: 750 }}>
          No SuperLikes yet
        </Typography>
        <Typography
          variant="body2"
          color="text.secondary"
          sx={{ maxWidth: 320 }}
        >
          Like a post, then tap ✦ beside the heart to send its author QORT with
          an emoji and a message. SuperLiked posts show up here.
        </Typography>
      </Status>
    );
  }

  return (
    <Box data-testid="superliked-posts">
      <List>
        {posts.map((post) => (
          // Each post in a row of its own: a post from someone you hid or
          // blocked hides its parent, which must not be the whole list.
          <div
            key={`${post.qortalMetadata.name}-${post.qortalMetadata.identifier}`}
            data-testid="superliked-row"
          >
            <PostWrapper
              post={post}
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
          </div>
        ))}
      </List>
      {hasMore ? (
        <Box sx={{ display: 'flex', justifyContent: 'center', p: 2 }}>
          <Button
            disabled={loading}
            onClick={() => void loadPage()}
            startIcon={loading ? <CircularProgress size={14} /> : undefined}
            sx={{ color: superGoldText, fontWeight: 700 }}
          >
            {loading ? 'Loading…' : 'Show more'}
          </Button>
        </Box>
      ) : null}
    </Box>
  );
}
