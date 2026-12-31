import { useEffect, useRef, useCallback } from 'react';
import { useGlobal, EnumCollisionStrength } from 'qapp-core';
import {
  cachedHashString,
  cachedSearchPrefix,
  rememberedHttpSearch,
  searchQdnResources,
} from '../utils/qdnResourceSearch';
import { useAtom, useAtomValue, useStore } from 'jotai';
import {
  followedPostNotificationsHiddenAtom,
  revsHiddenAtom,
} from '../state/global/settings';
import {
  notificationsAtom,
  notificationsUserNameAtom,
  isLoadingNotificationsAtom,
  notificationsErrorAtom,
  shownNotificationIdsAtom,
  Notification,
} from '../state/global/notifications';
import { useFollowedNamesDB } from './useFollowingListDB';
import {
  ENTITY_POST,
  ENTITY_REPLY,
  ENTITY_REPLY_PRIVATE,
  ENTITY_ROOT,
} from '../constants/qdn';
import { loadLikeNotifications } from '../utils/likeNotifications';
import { loadSuperLikeNotifications } from '../utils/superLikeNotifications';
import { prefetchNotificationPosts } from '../utils/notificationPosts';
import {
  sameNotifications,
  withPreservedReadState,
} from '../utils/notifications';
import {
  accountMentionNotificationSearch,
  commentNotificationKind,
  commentNotificationSearch,
  followedPostNotificationSearch,
  mentionNotificationSearch,
  isOwnReply,
  isReplyToYou,
  replyMentionNotificationSearch,
  replyNotificationSearch,
  revMentionNotificationSearch,
  revReplyNotificationSearch,
  revReplyToYouNotificationSearch,
  superLikeMentionNotificationSearch,
} from '../utils/notificationQueries';
import { accountMentionKinds, torqSearchPrefix } from '../utils/mentionMarkers';
import { revSearchPrefix } from '../utils/revQdn';
import {
  revIdentifierFromDescription,
  revReplyAnswerMarker,
  revReplyMentionMarker,
  revReplyNotificationPrefix,
} from '../utils/revReplies';
import { unfollowsFromFollowRows } from '../utils/followerNotifications';
import { searchResourcesOverHttp } from '../utils/feedCounts';
import { subscribeNotificationRefresh } from '../utils/homeFeedRefresh';
import { afterStartup } from '../utils/startupSettled';
import { recordError } from '../utils/errorLog';
import { useCachedFetchPublish } from './useCachedFetchPublish';
import { nameKey } from '../utils/tqc1';
import { isTqc1Reply } from '../utils/tqc1Replies';

type NotificationResource = {
  name?: string;
  identifier?: string;
  updated?: number;
  created?: number;
  /** Only searches that ask for metadata get this. */
  metadata?: { description?: unknown };
};

const NOTIFICATION_POLL_MS = 80_000;
/** Home and the logo force a full refresh; taps closer together than this reuse the cache. */
const FORCED_REFRESH_GAP_MS = 30_000;
/** Only the newest notifications get their posts warmed up ahead of a click. */
export const NOTIFICATION_PREFETCH_LIMIT = 20;
/** The notification card pops up only for notifications this recent. */
const POP_UP_WINDOW_MS = 24 * 60 * 60 * 1000;

function whenIdle(task: () => void) {
  const idle = (
    globalThis as {
      requestIdleCallback?: (
        callback: () => void,
        options?: { timeout: number }
      ) => number;
    }
  ).requestIdleCallback;
  if (typeof idle === 'function') idle(task, { timeout: 5000 });
  else setTimeout(task, 1500);
}

/**
 * Hook to fetch and track notifications for the authenticated user
 * Automatically fetches when the user's name becomes available
 * Polls every 80 seconds while the app is on screen, and only publishes
 * a new list when something changed
 * Stores data in Jotai atoms for app-wide access
 * Clears notifications when user name changes
 */
export function useNotifications(): {
  notifications: Notification[];
  isLoading: boolean;
  error: string | null;
  refetch: (fresh?: boolean) => Promise<void>;
} {
  const { identifierOperations, auth, lists } = useGlobal();
  const fetchPublish = useCachedFetchPublish();
  const jotai = useStore();
  const [notifications, setNotifications] = useAtom(notificationsAtom);
  const [, setNotificationsUserName] = useAtom(notificationsUserNameAtom);
  const [isLoading, setIsLoading] = useAtom(isLoadingNotificationsAtom);
  const [error, setError] = useAtom(notificationsErrorAtom);
  const revsHidden = useAtomValue(revsHiddenAtom);
  // Read inside a running fetch, so turning Revs off stops its Rev searches.
  const revsHiddenRef = useRef(revsHidden);
  revsHiddenRef.current = revsHidden;
  const followedPostsHidden = useAtomValue(followedPostNotificationsHiddenAtom);
  // Likewise, hiding posts from people you follow stops their search.
  const followedPostsHiddenRef = useRef(followedPostsHidden);
  followedPostsHiddenRef.current = followedPostsHidden;
  const fetchFollowedNames = useFollowedNamesDB();

  const intervalRef = useRef<number | null>(null);
  const previousNameRef = useRef<string | undefined>(auth?.name);
  const notificationsRef = useRef(notifications);
  notificationsRef.current = notifications;
  const inFlightRef = useRef(false);
  const rerunRef = useRef(false);
  const lastForcedRef = useRef(0);
  const lastLoadedRef = useRef(0);

  const fetchNotifications = useCallback(
    async (fresh = false) => {
      let force = fresh;
      if (force) {
        const now = Date.now();
        if (now - lastForcedRef.current < FORCED_REFRESH_GAP_MS) force = false;
        else lastForcedRef.current = now;
      }
      // A call while a refresh is still running waits for it, then runs once
      // more, so a change made meanwhile (such as turning Revs on) is fetched.
      if (inFlightRef.current && !force) {
        rerunRef.current = true;
        return;
      }
      const search = (params: Parameters<typeof searchQdnResources>[1]) =>
        searchQdnResources(lists, params, { fresh: force });
      // A search for a mark in the description sends no `prefix`, so Core
      // matches its identifier anywhere. Keep the rows that start with it.
      const searchMarks = async (params: Parameters<typeof search>[0]) =>
        (await search(params)).filter((row) =>
          row?.identifier?.startsWith(params.identifier)
        );
      try {
        if (!auth?.name || !identifierOperations) {
          if (notificationsRef.current.length > 0) setNotifications([]);
          setNotificationsUserName(null);
          return;
        }
        inFlightRef.current = true;

        if (notificationsRef.current.length === 0) setIsLoading(true);
        setError(null);

        // Get current notifications to preserve unread status
        const currentNotifications = notificationsRef.current;
        const existingNotificationsMap = new Map<string, Notification>();
        currentNotifications.forEach((n) => {
          existingNotificationsMap.set(n.id, n);
        });

        const allNotifications: Notification[] = [];
        // A search that fails keeps what it found last time. Only when every
        // one fails is the refresh a failure, shown with a Retry.
        let tried = 0;
        let failed = 0;
        const keepPrevious = (
          err: unknown,
          ...types: Notification['type'][]
        ) => {
          failed += 1;
          recordError(err, 'Notifications');
          allNotifications.push(
            ...currentNotifications.filter((notification) =>
              types.includes(notification.type)
            )
          );
        };
        // The same, for searches that share a type: by the start of the id.
        const keepPreviousIds = (err: unknown, ...starts: string[]) => {
          failed += 1;
          recordError(err, 'Notifications');
          allNotifications.push(
            ...currentNotifications.filter((notification) =>
              starts.some((start) => notification.id.startsWith(start))
            )
          );
        };

        // 1. Fetch new followers
        tried += 1;
        try {
          const followHash = await cachedHashString(
            identifierOperations,
            'follow',
            EnumCollisionStrength.HIGH
          );
          const userHash = await cachedHashString(
            identifierOperations,
            auth.name,
            EnumCollisionStrength.HIGH
          );

          if (followHash && userHash) {
            const followIdentifier = followHash + userHash;

            const followResources = (await search({
              identifier: followIdentifier,
              service: 'DOCUMENT',
              limit: 0,
              prefix: true,
              reverse: true,
            })) as NotificationResource[];
            const newestFollows = followResources
              .filter((resource) => resource?.name)
              .sort(
                (left, right) =>
                  (right.updated || right.created || 0) -
                  (left.updated || left.created || 0)
              )
              .slice(0, 40);
            for (const resource of newestFollows) {
              if (resource && resource.name) {
                const notificationId = `follower-${resource.name}-${resource.identifier}`;
                const existingNotification =
                  existingNotificationsMap.get(notificationId);

                // Always add the notification, but preserve unread status if it already exists
                allNotifications.push({
                  id: notificationId,
                  type: 'follower',
                  userName: resource.name,
                  message: 'started following you',
                  timestamp: resource.updated || resource.created || 0,
                  unread: existingNotification
                    ? existingNotification.unread
                    : true, // New notifications are unread
                });
              }
            }
            // The search above leaves deleted follows out, which is what an
            // unfollow is. A failed search keeps the ones already on the list.
            // Kept like the searches above, so a tick doesn't repeat it.
            try {
              const unfollows = unfollowsFromFollowRows(
                await rememberedHttpSearch(
                  `unfollows:${followIdentifier}`,
                  () =>
                    searchResourcesOverHttp({
                      service: 'DOCUMENT',
                      identifier: followIdentifier,
                      prefix: 'false',
                      limit: '0',
                      reverse: 'true',
                      mode: 'ALL',
                      excludeblocked: 'true',
                    }),
                  force
                )
              );
              for (const unfollow of unfollows) {
                const notificationId = `unfollow-${unfollow.name}-${unfollow.at}`;
                const existingNotification =
                  existingNotificationsMap.get(notificationId);
                allNotifications.push({
                  id: notificationId,
                  type: 'unfollow',
                  userName: unfollow.name,
                  message: 'unfollowed you',
                  timestamp: unfollow.at,
                  unread: existingNotification
                    ? existingNotification.unread
                    : true,
                });
              }
            } catch (err) {
              console.error('Error fetching unfollows:', err);
              allNotifications.push(
                ...currentNotifications.filter(
                  (notification) => notification.type === 'unfollow'
                )
              );
            }
          }
        } catch (err) {
          console.error('Error fetching followers:', err);
          keepPrevious(err, 'follower', 'unfollow');
        }
        const prefix = await cachedSearchPrefix(
          identifierOperations,
          ENTITY_POST,
          ENTITY_ROOT
        );
        const replyPrefix = await cachedSearchPrefix(
          identifierOperations,
          ENTITY_REPLY,
          ''
        );
        const groupReplyPrefix = await cachedSearchPrefix(
          identifierOperations,
          ENTITY_REPLY_PRIVATE,
          ''
        );
        const followedUsers = followedPostsHiddenRef.current
          ? []
          : await fetchFollowedNames();
        const hashedName = await cachedHashString(
          identifierOperations,
          auth.name,
          EnumCollisionStrength.HIGH
        );

        // Mentions from anyone. Hub's Quitter alert uses this same marker.
        if (prefix && hashedName) {
          tried += 1;
          try {
            const mentions = (await searchMarks(
              mentionNotificationSearch(prefix, hashedName)
            )) as NotificationResource[];

            // Process mentions
            for (const mention of mentions) {
              if (mention && mention.name) {
                const notificationId = `mention-${mention.identifier}`;
                const existingNotification =
                  existingNotificationsMap.get(notificationId);

                // Always add the notification, but preserve unread status if it already exists
                allNotifications.push({
                  id: notificationId,
                  type: 'mention',
                  userName: mention.name,
                  message: 'mentioned you in a post',
                  timestamp: mention.updated || mention.created || 0,
                  unread: existingNotification
                    ? existingNotification.unread
                    : true, // New notifications are unread
                  postId: mention.identifier,
                  postName: mention.name,
                });
              }
            }
          } catch (err) {
            console.error('Error fetching mentions:', err);
            keepPreviousIds(err, 'mention-');
          }
        }

        // A SuperLike's message that mentions you. Its own mark, as the post's
        // author already hears of the SuperLike and isn't marked in it.
        if (replyPrefix && hashedName) {
          tried += 1;
          try {
            const mentions = (await searchMarks(
              superLikeMentionNotificationSearch(replyPrefix, hashedName)
            )) as NotificationResource[];
            for (const mention of mentions) {
              if (!mention?.name || !mention.identifier) continue;
              const notificationId = `superlike-mention-${mention.identifier}`;
              const existingNotification =
                existingNotificationsMap.get(notificationId);
              allNotifications.push({
                id: notificationId,
                type: 'mention',
                userName: mention.name,
                message: 'mentioned you in a SuperLike',
                timestamp: mention.updated || mention.created || 0,
                unread: existingNotification
                  ? existingNotification.unread
                  : true,
                postId: mention.identifier,
                postName: mention.name,
              });
            }
          } catch (err) {
            console.error('Error fetching SuperLike mentions:', err);
            keepPreviousIds(err, 'superlike-mention-');
          }
        }

        // Replies that mention you. One to your own post is told as a reply.
        if (replyPrefix && hashedName) {
          tried += 1;
          try {
            const mentions = (await searchMarks(
              replyMentionNotificationSearch(replyPrefix, hashedName)
            )) as NotificationResource[];
            for (const mention of mentions) {
              if (!mention?.name || !mention.identifier) continue;
              if (isOwnReply(mention.name, auth.name)) continue;
              if (isReplyToYou(mention.metadata?.description, hashedName)) {
                continue;
              }
              const notificationId = `reply-mention-${mention.identifier}`;
              const existingNotification =
                existingNotificationsMap.get(notificationId);
              allNotifications.push({
                id: notificationId,
                type: 'mention',
                userName: mention.name,
                message: 'mentioned you in a reply',
                timestamp: mention.updated || mention.created || 0,
                unread: existingNotification
                  ? existingNotification.unread
                  : true,
                postId: mention.identifier,
                postName: mention.name,
              });
            }
          } catch (err) {
            console.error('Error fetching reply mentions:', err);
            keepPreviousIds(err, 'reply-mention-');
          }
        }

        // Posts and replies that open a Q-App or website your account
        // publishes, under whichever of your names.
        const hashedAddress = auth.address
          ? await cachedHashString(
              identifierOperations,
              auth.address,
              EnumCollisionStrength.HIGH
            )
          : null;
        if (prefix && hashedAddress) {
          tried += 1;
          try {
            const found = (await searchMarks(
              accountMentionNotificationSearch(
                torqSearchPrefix(prefix),
                hashedAddress
              )
            )) as NotificationResource[];
            for (const post of found) {
              if (!post?.name || !post.identifier) continue;
              // Yours: marked only when the node couldn't say whose name it was.
              if (post.name === auth.name) continue;
              const kinds = accountMentionKinds(
                post.metadata?.description,
                hashedAddress
              );
              for (const kind of kinds) {
                const notificationId = `${kind}-mention-${post.identifier}`;
                const existingNotification =
                  existingNotificationsMap.get(notificationId);
                allNotifications.push({
                  id: notificationId,
                  type: 'mention',
                  userName: post.name,
                  message:
                    kind === 'app'
                      ? 'mentioned your Q-App'
                      : 'mentioned your website',
                  timestamp: post.updated || post.created || 0,
                  unread: existingNotification
                    ? existingNotification.unread
                    : true,
                  postId: post.identifier,
                  postName: post.name,
                });
              }
            }
          } catch (err) {
            console.error('Error fetching Q-App and website mentions:', err);
            keepPreviousIds(err, 'app-mention-', 'website-mention-');
          }
        }

        // Revs that mention you, from anyone. Hub's Rev alert uses this marker.
        // Nothing about Revs is looked for while they are off.
        if (hashedName && !revsHiddenRef.current) {
          tried += 1;
          try {
            const revPrefix = await revSearchPrefix(identifierOperations);
            const revMentions = (await searchMarks(
              revMentionNotificationSearch(revPrefix, hashedName)
            )) as NotificationResource[];
            for (const rev of revMentions) {
              if (!rev?.name || !rev.identifier) continue;
              const notificationId = `rev-mention-${rev.identifier}`;
              const existingNotification =
                existingNotificationsMap.get(notificationId);
              allNotifications.push({
                id: notificationId,
                type: 'rev-mention',
                userName: rev.name,
                message: 'mentioned you in a Rev',
                timestamp: rev.updated || rev.created || 0,
                unread: existingNotification
                  ? existingNotification.unread
                  : true,
                revName: rev.name,
                revIdentifier: rev.identifier,
              });
            }
          } catch (err) {
            console.error('Error fetching Rev mentions:', err);
            keepPrevious(err, 'rev-mention');
          }
        }

        // Replies to your Revs. Each one's description names its Rev.
        if (hashedName && !revsHiddenRef.current) {
          tried += 1;
          try {
            const revReplyPrefix =
              await revReplyNotificationPrefix(identifierOperations);
            const revReplies = (await searchMarks(
              revReplyNotificationSearch(revReplyPrefix, hashedName)
            )) as NotificationResource[];
            for (const reply of revReplies) {
              if (!reply?.name || !reply.identifier) continue;
              if (isOwnReply(reply.name, auth.name)) continue;
              const revIdentifier = revIdentifierFromDescription(
                reply.metadata?.description
              );
              if (!revIdentifier) continue;
              const notificationId = `rev-reply-${reply.identifier}`;
              const existingNotification =
                existingNotificationsMap.get(notificationId);
              allNotifications.push({
                id: notificationId,
                type: 'rev-reply',
                userName: reply.name,
                message: 'replied to your Rev',
                timestamp: reply.updated || reply.created || 0,
                unread: existingNotification
                  ? existingNotification.unread
                  : true,
                revName: auth.name,
                revIdentifier,
              });
            }
          } catch (err) {
            console.error('Error fetching Rev replies:', err);
            keepPrevious(err, 'rev-reply');
          }
        }

        // Rev replies, on anyone's Rev, that answer you or @mention you.
        if (hashedName && !revsHiddenRef.current) {
          tried += 1;
          try {
            const revReplyPrefix =
              await revReplyNotificationPrefix(identifierOperations);
            const kinds = [
              {
                marker: revReplyAnswerMarker(hashedName),
                id: 'rev-answer-',
                type: 'rev-reply' as const,
                message: 'replied to you on a Rev',
              },
              {
                marker: revReplyMentionMarker(hashedName),
                id: 'rev-reply-mention-',
                type: 'rev-mention' as const,
                message: 'mentioned you in a Rev reply',
              },
            ];
            const found = await Promise.all(
              kinds.map(
                async ({ marker }) =>
                  (await searchMarks(
                    revReplyToYouNotificationSearch(revReplyPrefix, marker)
                  )) as NotificationResource[]
              )
            );
            // A reply that answers you and names you too is told once.
            const told = new Set<string>();
            for (const [index, kind] of kinds.entries()) {
              for (const reply of found[index]) {
                if (!reply?.name || !reply.identifier) continue;
                if (isOwnReply(reply.name, auth.name)) continue;
                if (told.has(reply.identifier)) continue;
                const revIdentifier = revIdentifierFromDescription(
                  reply.metadata?.description
                );
                if (!revIdentifier) continue;
                told.add(reply.identifier);
                const notificationId = `${kind.id}${reply.identifier}`;
                const existingNotification =
                  existingNotificationsMap.get(notificationId);
                allNotifications.push({
                  id: notificationId,
                  type: kind.type,
                  userName: reply.name,
                  message: kind.message,
                  timestamp: reply.updated || reply.created || 0,
                  unread: existingNotification
                    ? existingNotification.unread
                    : true,
                  revIdentifier,
                  replyName: reply.name,
                  replyIdentifier: reply.identifier,
                });
              }
            }
          } catch (err) {
            console.error('Error fetching Rev replies to you:', err);
            keepPreviousIds(err, 'rev-answer-', 'rev-reply-mention-');
          }
        }

        // Replies from anyone, not only people you follow.
        if (replyPrefix && hashedName) {
          tried += 1;
          try {
            const replies = (await searchMarks(
              replyNotificationSearch(replyPrefix, hashedName)
            )) as NotificationResource[];

            // Process replies
            for (const reply of replies) {
              if (reply && reply.name && !isOwnReply(reply.name, auth.name)) {
                const notificationId = `reply-${reply.identifier}`;
                const existingNotification =
                  existingNotificationsMap.get(notificationId);

                // Always add the notification, but preserve unread status if it already exists
                allNotifications.push({
                  id: notificationId,
                  type: 'reply',
                  userName: reply.name,
                  message: 'replied to your post',
                  timestamp: reply.updated || reply.created || 0,
                  unread: existingNotification
                    ? existingNotification.unread
                    : true, // New notifications are unread
                  postId: reply.identifier,
                  postName: reply.name,
                });
              }
            }
          } catch (err) {
            console.error('Error fetching replies:', err);
            keepPrevious(err, 'reply');
          }
        }

        // Replies to your private group posts. Their text is encrypted, but
        // the reply mark stays in the public description.
        if (groupReplyPrefix && hashedName) {
          tried += 1;
          try {
            const replies = (await searchMarks(
              replyNotificationSearch(groupReplyPrefix, hashedName)
            )) as NotificationResource[];
            for (const reply of replies) {
              if (!reply?.name || !reply.identifier) continue;
              if (isOwnReply(reply.name, auth.name)) continue;
              const notificationId = `group-reply-${reply.identifier}`;
              const existingNotification =
                existingNotificationsMap.get(notificationId);
              allNotifications.push({
                id: notificationId,
                type: 'reply',
                userName: reply.name,
                message: 'replied to your group post',
                timestamp: reply.updated || reply.created || 0,
                unread: existingNotification
                  ? existingNotification.unread
                  : true,
                postId: reply.identifier,
                postName: reply.name,
              });
            }
          } catch (err) {
            console.error('Error fetching group replies:', err);
            keepPreviousIds(err, 'group-reply-');
          }
        }

        // Torq Standard comments that answer or mention you, from any app.
        tried += 1;
        try {
          const key = await nameKey(auth.name);
          const comments = (await search(
            commentNotificationSearch(key)
          )) as NotificationResource[];
          for (const comment of comments) {
            if (!comment?.name || !isTqc1Reply(comment.identifier)) continue;
            if (isOwnReply(comment.name, auth.name)) continue;
            const kind = commentNotificationKind(
              comment.metadata?.description,
              key
            );
            if (!kind) continue;
            const notificationId = `comment-${comment.name}-${comment.identifier}`;
            const existingNotification =
              existingNotificationsMap.get(notificationId);
            allNotifications.push({
              id: notificationId,
              type: kind,
              userName: comment.name,
              message:
                kind === 'reply'
                  ? 'replied to you'
                  : 'mentioned you in a comment',
              timestamp: comment.updated || comment.created || 0,
              unread: existingNotification ? existingNotification.unread : true,
              postId: comment.identifier,
              postName: comment.name,
            });
          }
        } catch (err) {
          console.error('Error fetching comments:', err);
          keepPreviousIds(err, 'comment-');
        }

        if (prefix && followedUsers.length > 0) {
          tried += 1;
          try {
            const posts = (await search(
              followedPostNotificationSearch(prefix, followedUsers)
            )) as NotificationResource[];
            for (const post of posts) {
              if (!post?.name || !post.identifier) continue;
              const notificationId = `post-${post.identifier}`;
              const existingNotification =
                existingNotificationsMap.get(notificationId);
              allNotifications.push({
                id: notificationId,
                type: 'post',
                userName: post.name,
                message: 'posted',
                timestamp: post.updated || post.created || 0,
                unread: existingNotification
                  ? existingNotification.unread
                  : true,
                postId: post.identifier,
                postName: post.name,
              });
            }
          } catch (err) {
            console.error('Error fetching posts from people you follow:', err);
            keepPrevious(err, 'post');
          }
        }

        tried += 1;
        try {
          const likeNotifications = await loadLikeNotifications({
            userName: auth.name,
            postPrefix: prefix || '',
            replyPrefix: replyPrefix || '',
            search: (params) =>
              search(params) as Promise<
                Array<{
                  name?: string;
                  identifier?: string;
                  created?: number;
                  updated?: number;
                }>
              >,
            hash: (value) =>
              cachedHashString(
                identifierOperations,
                value,
                EnumCollisionStrength.HIGH
              ),
          });
          allNotifications.push(...likeNotifications);
        } catch (err) {
          console.error('Error fetching likes:', err);
          keepPrevious(err, 'like');
        }

        tried += 1;
        try {
          // A SuperLike on one of your Revs opens the Rev.
          const superLikeRevPrefix = await revSearchPrefix(
            identifierOperations
          ).catch(() => '');
          const superLikeNotifications = await loadSuperLikeNotifications({
            userName: auth.name,
            replyPrefix: replyPrefix || '',
            revPrefix: superLikeRevPrefix,
            fresh: force,
            hash: (value) =>
              cachedHashString(
                identifierOperations,
                value,
                EnumCollisionStrength.HIGH
              ),
          });
          for (const notification of superLikeNotifications) {
            const existing = existingNotificationsMap.get(notification.id);
            allNotifications.push({
              ...notification,
              unread: existing ? existing.unread : true,
            });
          }
        } catch (err) {
          console.error('Error fetching SuperLikes:', err);
          keepPrevious(err, 'superlike');
        }

        // Nothing came back: keep the list as it was, and say so.
        if (failed > 0 && failed === tried) {
          throw new Error('Every notification search failed');
        }

        // Create a map of all fetched notifications by ID to handle duplicates
        const fetchedNotificationsMap = new Map<string, Notification>();
        allNotifications.forEach((n) => {
          // If we have multiple notifications with the same ID, keep the one with the latest timestamp
          const existing = fetchedNotificationsMap.get(n.id);
          if (!existing || n.timestamp > existing.timestamp) {
            fetchedNotificationsMap.set(n.id, n);
          }
        });

        // Keep existing notifications that weren't fetched (in case they're no longer relevant)
        // But for now, we'll replace all with the fetched ones
        const latest = new Map(
          notificationsRef.current.map((notification) => [
            notification.id,
            notification,
          ])
        );
        const finalNotifications = Array.from(
          fetchedNotificationsMap.values()
        ).map((notification) =>
          withPreservedReadState(latest.get(notification.id), notification)
        );

        // Sort by timestamp (newest first)
        finalNotifications.sort((a, b) => b.timestamp - a.timestamp);

        // An unchanged list must not re-render the app shell and every post.
        if (!sameNotifications(notificationsRef.current, finalNotifications)) {
          setNotifications(finalNotifications);
          // Posts a notification card may pop up for are fetched ahead of a
          // click. The rest wait until a list of notifications is open
          // (useWarmNotificationPosts).
          const shown = new Set(jotai.get(shownNotificationIdsAtom));
          const since = Date.now() - POP_UP_WINDOW_MS;
          const warm = finalNotifications
            .filter(
              (notification) =>
                notification.unread &&
                notification.timestamp > since &&
                !shown.has(notification.id)
            )
            .slice(0, NOTIFICATION_PREFETCH_LIMIT);
          if (warm.length > 0) {
            whenIdle(() => {
              void prefetchNotificationPosts(warm, fetchPublish);
            });
          }
        }
        setNotificationsUserName(auth.name);
        lastLoadedRef.current = Date.now();
      } catch (err) {
        console.error('Error fetching notifications:', err);
        recordError(err, 'Notifications');
        setError("Couldn't load notifications");
      } finally {
        inFlightRef.current = false;
        setIsLoading(false);
        if (rerunRef.current) {
          rerunRef.current = false;
          void fetchNotificationsRef.current();
        }
      }
    },
    [
      auth?.name,
      auth?.address,
      identifierOperations,
      lists,
      setNotifications,
      setNotificationsUserName,
      setIsLoading,
      setError,
      fetchFollowedNames,
      fetchPublish,
      jotai,
    ]
  );
  // The rerun above uses the newest callback, such as after an account switch.
  const fetchNotificationsRef = useRef(fetchNotifications);
  fetchNotificationsRef.current = fetchNotifications;

  // Clear notifications when user name changes
  useEffect(() => {
    // If there was a previous name and it's different from current, clear everything
    if (previousNameRef.current && previousNameRef.current !== auth?.name) {
      console.log('User name changed, clearing notifications:', {
        from: previousNameRef.current,
        to: auth?.name,
      });
      setNotifications([]);
      setNotificationsUserName(null);
      setIsLoading(false);
      setError(null);
    }
    previousNameRef.current = auth?.name;
  }, [
    auth?.name,
    setNotifications,
    setNotificationsUserName,
    setIsLoading,
    setError,
  ]);

  useEffect(() => {
    return subscribeNotificationRefresh(() => {
      void fetchNotifications(true);
    });
  }, [fetchNotifications]);

  // Fetch notifications when user's name becomes available
  useEffect(() => {
    if (auth?.name && identifierOperations) {
      // The first fetch waits until the open's first page is in.
      const cancelFirst = afterStartup(() => void fetchNotifications());

      // Poll while the app is on screen. Coming back after a while
      // refreshes at once instead of waiting for the next tick.
      intervalRef.current = setInterval(() => {
        if (typeof document !== 'undefined' && document.hidden) return;
        fetchNotifications();
      }, NOTIFICATION_POLL_MS);
      const onVisibility = () => {
        if (document.hidden) return;
        if (Date.now() - lastLoadedRef.current >= NOTIFICATION_POLL_MS) {
          void fetchNotifications();
        }
      };
      document.addEventListener('visibilitychange', onVisibility);

      return () => {
        cancelFirst();
        document.removeEventListener('visibilitychange', onVisibility);
        if (intervalRef.current) {
          clearInterval(intervalRef.current);
          intervalRef.current = null;
        }
      };
    } else {
      // Clear notifications if no auth
      setNotifications([]);
      setNotificationsUserName(null);
    }
  }, [
    auth?.name,
    identifierOperations,
    fetchNotifications,
    setNotifications,
    setNotificationsUserName,
    // Turning Revs, or posts from people you follow, on or off fetches
    // again at once.
    revsHidden,
    followedPostsHidden,
  ]);

  return {
    notifications,
    isLoading,
    error,
    refetch: fetchNotifications,
  };
}
