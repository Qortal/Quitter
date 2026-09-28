import { Post, PostData } from './Post';
import { RenderBoundary } from './RenderBoundary';
import { useOriginalPostData } from '../hooks/useOriginalPostData';
import { LoaderItem } from './LoaderState';
import { HiddenPostRow } from './HiddenPostRow';
import { useAtomValue } from 'jotai';
import { memo, useMemo } from 'react';
import {
  applyOptimisticEdit,
  optimisticEditsAtom,
} from '../utils/optimisticEdit';
import { useGlobal } from 'qapp-core';
import { hiddenUsersAtom, hiddenWordsAtom } from '../state/global/settings';
import { Vanishing } from './Vanish';
import { useRemovalPhase } from '../hooks/useRemovedSnapshot';
import { useStaggeredMount } from '../hooks/useStaggeredMount';
import { blockedNamesAtom } from '../state/global/blockedNames';
import {
  isReplyUnderUser,
  postContainsHiddenWord,
  postIsFromHiddenUser,
} from '../utils/contentFilters';

function shouldHideDisplayPost(
  post: PostData,
  hiddenWords: string[],
  hiddenUsers: string[],
  ignoreHiddenUserFilter = false,
  viewerName?: string | null
) {
  if (postContainsHiddenWord(post.data?.text, hiddenWords)) return true;
  if (ignoreHiddenUserFilter) return false;
  if (!postIsFromHiddenUser(post, hiddenUsers)) return false;
  // Keep comments on the viewer's own posts even when the author is hidden.
  return !isReplyUnderUser(post, viewerName);
}

interface PostWrapperProps {
  post: PostData;
  ignoreContentFilter?: boolean;
  ignoreHiddenUserFilter?: boolean;
  onLike?: (postId: string, isLiked: boolean) => void;
  onRetweet?: (postId: string, post: PostData) => void;
  onReply?: (postId: string, postName: string) => void;
  onShare?: (postId: string, postName: string) => void;
  onEdit?: (postId: string, post: PostData) => void;
  onDelete?: (post: PostData) => void;
  onPin?: (postId: string, postName: string) => void;
  onClick?: (postId: string, postName: string, focusReplyId?: string) => void;
  onOpenReply?: (replyId: string, replyName: string) => void;
  onUserClick?: (userName: string) => void;
  onHashtagClick?: (hashtag: string) => void;
  onFollow?: (userName: string) => void;
  onUnfollow?: (userName: string) => void;
  isPinned?: boolean;
  isReplyInThread?: boolean;
  repliesBelow?: boolean;
  showThreadReplyTo?: boolean;
  threadDepth?: number;
  threadTint?: string;
  replyCountOverride?: number;
  wide?: boolean;
  /**
   * Show a skeleton first and render the card a few at a time. For feed
   * posts below the first screen: a whole page of cards rendered at once
   * stalls scrolling.
   */
  renderLater?: boolean;
}

/**
 * Wrapper component that handles fetching original post data for reposts
 * and passes it to the Post component.
 * Memoized: a list re-render (a page arriving, the shell updating) skips the
 * cards whose post and handlers did not change.
 */
export const PostWrapper = memo(function PostWrapper(props: PostWrapperProps) {
  return (
    <RenderBoundary
      label="This post couldn’t be shown."
      resetKey={props.post?.qortalMetadata?.identifier}
    >
      <PostCard {...props} />
    </RenderBoundary>
  );
});

function PostCard(props: PostWrapperProps) {
  const {
    post,
    ignoreContentFilter = false,
    ignoreHiddenUserFilter = false,
    renderLater = false,
    ...otherProps
  } = props;
  const ready = useStaggeredMount(renderLater);
  const hiddenWords = useAtomValue(hiddenWordsAtom);
  const hiddenUsers = useAtomValue(hiddenUsersAtom);
  const removal = useRemovalPhase(
    post.qortalMetadata?.name,
    post.qortalMetadata?.identifier
  );
  const blockedNames = useAtomValue(blockedNamesAtom);
  const { auth } = useGlobal();
  const viewerName = auth?.name || null;
  const optimisticEdits = useAtomValue(optimisticEditsAtom);
  const editedPost = useMemo(
    () => applyOptimisticEdit(post, optimisticEdits),
    [optimisticEdits, post]
  );

  // Determine if this is a repost
  const isRepost = !!editedPost.data?.repostMetadata;

  // If this is a repost, fetch the TRUE original post data
  // Otherwise just use the post as-is
  const originalLookup = useOriginalPostData(editedPost);
  const originalPostData = originalLookup.post;
  const blockedAuthor = [
    post.qortalMetadata?.name,
    post.data?.repostMetadata?.originalPostName,
  ].some((name) => !!name && blockedNames.has(name));

  if (removal === 'gone') {
    return <HiddenPostRow />;
  }

  if (blockedAuthor) {
    return <HiddenPostRow />;
  }

  if (
    !ignoreContentFilter &&
    shouldHideDisplayPost(
      editedPost,
      hiddenWords,
      hiddenUsers,
      ignoreHiddenUserFilter,
      viewerName
    )
  ) {
    return <HiddenPostRow />;
  }

  // Show a loader only while the original is still being read.
  // A blocked or missing original used to stay on this loader forever.
  if (isRepost && originalLookup.pending) {
    return <LoaderItem />;
  }

  // If this is a repost, merge the reposter's info with the original post's content
  // This ensures we always show the TRUE original post content, even if reposting a repost
  const mergedPost: PostData =
    isRepost && originalPostData
      ? {
          ...editedPost,
          // Use the ORIGINAL post's metadata for replies/interactions (identifier, name, service)
          // This ensures replies go to the original post, consolidating discussion
          qortalMetadata: originalPostData.qortalMetadata,
          // Preserve who actually did the reposting (for UI display)
          reposterName: editedPost.qortalMetadata.name,
          reposterIdentifier: editedPost.qortalMetadata.identifier,
          reposterService: editedPost.qortalMetadata.service,
          // Use the TRUE original post's data (content from the first post in the chain)
          data: {
            ...originalPostData.data,
            // Keep the repostMetadata so Post component knows it's a repost
            repostMetadata: editedPost.data.repostMetadata,
          },
        }
      : originalPostData || editedPost;
  const displayPost = applyOptimisticEdit(mergedPost, optimisticEdits);

  if (
    !ignoreContentFilter &&
    shouldHideDisplayPost(
      displayPost,
      hiddenWords,
      hiddenUsers,
      ignoreHiddenUserFilter,
      viewerName
    )
  ) {
    return <HiddenPostRow />;
  }

  if (!ready) return <LoaderItem />;

  const card = (
    <Post
      post={displayPost}
      feedAnchor={post.qortalMetadata?.identifier}
      {...otherProps}
    />
  );
  if (removal === 'vanishing') return <Vanishing active>{card}</Vanishing>;
  return card;
}
