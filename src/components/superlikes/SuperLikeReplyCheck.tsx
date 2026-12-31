import { useEffect } from 'react';
import type { PostData } from '../Post';
import { useSuperLikes } from '../../hooks/useSuperLikes';
import {
  readSuperLikeReplyTag,
  superLikeMarkFor,
  superLikeMarks,
} from '../../utils/superLikes';
import { readReplyLocation } from '../../utils/replyAncestry';

/**
 * A SuperLike's message shows even from someone the viewer hid. It counts
 * only when its parent's checked SuperLikes include the payment it names,
 * from its author, so a hidden person can't get past by tagging a reply.
 */
export function SuperLikeReplyCheck({
  post,
  onConfirmed,
}: {
  post: PostData;
  onConfirmed: () => void;
}) {
  const tag = readSuperLikeReplyTag(post.data);
  const parent = tag ? readReplyLocation(post.data) : null;
  const parentSuperLikes = useSuperLikes(
    parent?.identifier ?? '',
    parent?.name ?? '',
    Boolean(parent)
  );
  const confirmed = Boolean(
    tag &&
      parent &&
      superLikeMarkFor(
        superLikeMarks(
          parentSuperLikes.supporters.flatMap(
            (supporter) => supporter.superLikes
          )
        ),
        tag.signature,
        post.qortalMetadata.name
      )
  );
  useEffect(() => {
    if (confirmed) onConfirmed();
  }, [confirmed, onConfirmed]);
  return null;
}
