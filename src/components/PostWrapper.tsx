import { Post, PostData } from './Post';
import { useOriginalPostData } from '../hooks/useOriginalPostData';
import { LoaderItem } from './LoaderState';
import { useAtomValue } from 'jotai';
import { hiddenUsersAtom, hiddenWordsAtom } from '../state/global/settings';
import {
  HIDDEN_POST_MARKER,
  postContainsHiddenWord,
  postIsFromHiddenUser,
} from '../utils/contentFilters';

function HiddenResourceRow() {
  return <span {...{ [HIDDEN_POST_MARKER]: '' }} hidden />;
}

function shouldHideDisplayPost(
  post: PostData,
  hiddenWords: string[],
  hiddenUsers: string[],
  ignoreHiddenUserFilter = false
) {
  if (postContainsHiddenWord(post.data?.text, hiddenWords)) return true;
  if (ignoreHiddenUserFilter) return false;
  return postIsFromHiddenUser(post, hiddenUsers);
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
  onClick?: (postId: string, postName: string) => void;
  onUserClick?: (userName: string) => void;
  onHashtagClick?: (hashtag: string) => void;
  onFollow?: (userName: string) => void;
  onUnfollow?: (userName: string) => void;
  isPinned?: boolean;
  isReplyInThread?: boolean;
}

/**
 * Wrapper component that handles fetching original post data for reposts
 * and passes it to the Post component
 */
export function PostWrapper(props: PostWrapperProps) {
  const {
    post,
    ignoreContentFilter = false,
    ignoreHiddenUserFilter = false,
    ...otherProps
  } = props;
  const hiddenWords = useAtomValue(hiddenWordsAtom);
  const hiddenUsers = useAtomValue(hiddenUsersAtom);

  // Determine if this is a repost
  const isRepost = !!post.data?.repostMetadata;

  // If this is a repost, fetch the TRUE original post data
  // Otherwise just use the post as-is
  const originalPostData = useOriginalPostData(post);

  if (
    !ignoreContentFilter &&
    shouldHideDisplayPost(post, hiddenWords, hiddenUsers, ignoreHiddenUserFilter)
  ) {
    return <HiddenResourceRow />;
  }

  // Show loading state while fetching original post data (only for reposts)
  if (isRepost && !originalPostData) {
    return <LoaderItem />;
  }

  // If this is a repost, merge the reposter's info with the original post's content
  // This ensures we always show the TRUE original post content, even if reposting a repost
  const displayPost: PostData =
    isRepost && originalPostData
      ? {
          ...post,
          // Use the ORIGINAL post's metadata for replies/interactions (identifier, name, service)
          // This ensures replies go to the original post, consolidating discussion
          qortalMetadata: originalPostData.qortalMetadata,
          // Preserve who actually did the reposting (for UI display)
          reposterName: post.qortalMetadata.name,
          reposterIdentifier: post.qortalMetadata.identifier,
          reposterService: post.qortalMetadata.service,
          // Use the TRUE original post's data (content from the first post in the chain)
          data: {
            ...originalPostData.data,
            // Keep the repostMetadata so Post component knows it's a repost
            repostMetadata: post.data.repostMetadata,
          },
        }
        : originalPostData || post;

  if (
    !ignoreContentFilter &&
    shouldHideDisplayPost(
      displayPost,
      hiddenWords,
      hiddenUsers,
      ignoreHiddenUserFilter
    )
  ) {
    return <HiddenResourceRow />;
  }

  return <Post post={displayPost} {...otherProps} />;
}
