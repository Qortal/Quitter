import { useReposts } from './useReposts';

/**
 * Hook to fetch and track repost count for a specific post
 * @param postId - The identifier of the post
 * @param originalAuthor - The name of the original post author
 * @param shouldFetch - Whether to fetch the count (for lazy loading)
 * @returns The count of reposts for the post
 */
export function useRepostCount(
  postId: string,
  originalAuthor: string,
  shouldFetch: boolean = true
): number {
  return useReposts(postId, originalAuthor, shouldFetch).count;
}
