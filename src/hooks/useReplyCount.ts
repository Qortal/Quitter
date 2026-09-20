import { useReplies } from './useReplies';

/**
 * Hook to fetch and track reply count for a specific post
 * @param postId - The identifier of the post
 * @param groupId - Optional group ID if this is an encrypted post
 * @param shouldFetch - Whether to fetch the count (for lazy loading)
 * @returns The count of replies for the post
 */
export function useReplyCount(
  postId: string,
  groupId?: number,
  shouldFetch: boolean = true
): number {
  return useReplies(postId, groupId, shouldFetch).count;
}
