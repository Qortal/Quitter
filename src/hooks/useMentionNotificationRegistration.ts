import { useEffect, useRef } from 'react';
import { useAtomValue } from 'jotai';
import { useGlobal, EnumCollisionStrength } from 'qapp-core';
import { notificationPermissionAtom } from '../state/global/notifications';
import { ENTITY_POST, ENTITY_ROOT, ENTITY_REPLY } from '../constants/qdn';
import { loadFollowingList } from '../utils/followingStorageDB';

declare const qortalRequest: (params: any) => Promise<any>;

const APP_NAME = 'Quitter';
const SERVICE_DOCUMENT = 'DOCUMENT';

const FOLLOWING_POSTS_NOTIFICATION_ID = (userName: string) =>
  `quitter-following-posts-${userName}`;

/**
 * Updates the "following posts" push notification to match the current follow list.
 * Call after follow/unfollow. Pass targetUserName and action to include or exclude
 * that user (no duplicates when adding). If the user has no followed users, removes the notification.
 */
export async function updateFollowingPostsNotification(
  userName: string,
  identifierOperations: {
    buildSearchPrefix: (a: string, b: string) => Promise<string | undefined>;
  },
  targetUserName?: string,
  action?: 'follow' | 'unfollow'
): Promise<void> {
  try {
    const prefix = await identifierOperations.buildSearchPrefix(
      ENTITY_POST,
      ENTITY_ROOT
    );
    if (!prefix) return;

    let followedNames = (await loadFollowingList(userName)).map((u) => u.name);

    if (targetUserName !== undefined && action === 'follow') {
      if (!followedNames.includes(targetUserName)) {
        followedNames = [...followedNames, targetUserName];
      }
    } else if (targetUserName !== undefined && action === 'unfollow') {
      followedNames = followedNames.filter((n) => n !== targetUserName);
    }

    if (followedNames.length > 0) {
      await qortalRequest({
        action: 'NOTIFICATION_ADD',
        notifications: [
          {
            notificationId: FOLLOWING_POSTS_NOTIFICATION_ID(userName),
            link: `qortal://APP/${APP_NAME}/post/{name}/{identifier}`,
            image: '/arbitrary/THUMBNAIL/Quitter/qortal_avatar?async=true',
            message: { en: '{name} posted' },
            filters: {
              service: SERVICE_DOCUMENT,
              identifier: prefix,
              excludeBlocked: true,
              mode: 'ALL' as const,
              names: followedNames,
            },
          },
        ],
      });
    } else {
      await qortalRequest({
        action: 'NOTIFICATION_REMOVE',
        notificationIds: [FOLLOWING_POSTS_NOTIFICATION_ID(userName)],
      });
    }
  } catch (err) {
    console.error('Failed to update following-posts notification:', err);
  }
}

/**
 * Global hook: when notification permission is granted, registers NOTIFICATION_ADD
 * so the user receives push notifications for:
 * - mentions in posts
 * - main posts from users they follow
 * - replies to their posts
 * Run once in Layout.
 */
export function useMentionNotificationRegistration() {
  const { auth, identifierOperations } = useGlobal();
  const notificationPermission = useAtomValue(notificationPermissionAtom);
  const hasRequestedRef = useRef(false);

  useEffect(() => {
    const userName = auth?.name;
    if (!notificationPermission || !userName || !identifierOperations) {
      return;
    }
    if (hasRequestedRef.current) return;

    let cancelled = false;

    (async () => {
      try {
        const hashedName = await identifierOperations.hashString(
          userName,
          EnumCollisionStrength.HIGH
        );
        if (cancelled || !hashedName) return;
        if (hasRequestedRef.current) return;

        const prefix = await identifierOperations.buildSearchPrefix(
          ENTITY_POST,
          ENTITY_ROOT
        );
        if (cancelled) return;
        if (hasRequestedRef.current) return;

        const replyPrefix = await identifierOperations.buildSearchPrefix(
          ENTITY_REPLY,
          ''
        );
        if (cancelled) return;
        if (hasRequestedRef.current) return;

        const followedUsers = await loadFollowingList(userName);
        const followedNames =
          followedUsers.length > 0
            ? followedUsers.map((u) => u.name)
            : undefined;

        const mentionDescription = `~@${hashedName}~`;
        const replyDescription = `~rply${hashedName}~`;

        const notifications: Array<{
          notificationId: string;
          link: string;
          image: string;
          message: { en: string };
          filters: Record<string, unknown>;
        }> = [
          {
            notificationId: `quitter-mention-${userName}`,
            link: `qortal://APP/${APP_NAME}/post/{name}/{identifier}`,
            image: '/arbitrary/THUMBNAIL/Quitter/qortal_avatar?async=true',
            message: { en: '{name} mentioned you in a post' },
            filters: {
              service: SERVICE_DOCUMENT,
              identifier: prefix,
              description: mentionDescription,
              excludeBlocked: true,
              mode: 'ALL' as const,
            },
          },
          {
            notificationId: `quitter-reply-${userName}`,
            link: `qortal://APP/${APP_NAME}/post/{name}/{identifier}`,
            image: '/arbitrary/THUMBNAIL/Quitter/qortal_avatar?async=true',
            message: { en: '{name} replied to your post' },
            filters: {
              service: SERVICE_DOCUMENT,
              identifier: replyPrefix,
              description: replyDescription,
              excludeBlocked: true,
              mode: 'ALL' as const,
            },
          },
        ];

        if (followedNames && followedNames.length > 0) {
          notifications.push({
            notificationId: FOLLOWING_POSTS_NOTIFICATION_ID(userName),
            link: `qortal://APP/${APP_NAME}/post/{name}/{identifier}`,
            image: '/arbitrary/THUMBNAIL/Quitter/qortal_avatar?async=true',
            message: { en: '{name} posted' },
            filters: {
              service: SERVICE_DOCUMENT,
              identifier: prefix,
              excludeBlocked: true,
              mode: 'ALL' as const,
              names: followedNames,
            },
          });
        }
        await qortalRequest({
          action: 'NOTIFICATION_REMOVE',
        });
        hasRequestedRef.current = true;
        await qortalRequest({
          action: 'NOTIFICATION_ADD',
          notifications,
        });
      } catch (err) {
        console.error('Failed to register notifications:', err);
        hasRequestedRef.current = false;
        if (!cancelled) {
          console.error('Failed to register notifications:', err);
        }
      }
    })();

    return () => {
      cancelled = true;
    };
  }, [notificationPermission, auth?.name, identifierOperations]);
}
