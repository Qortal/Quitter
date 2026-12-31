import { useEffect, useRef } from 'react';
import { useAtomValue } from 'jotai';
import { useGlobal, EnumCollisionStrength } from 'qapp-core';
import { notificationPermissionAtom } from '../state/global/notifications';
import {
  followedPostNotificationsHiddenAtom,
  readFollowedPostNotificationsHidden,
  revsHiddenAtom,
} from '../state/global/settings';
import {
  ENTITY_POST,
  ENTITY_ROOT,
  ENTITY_REPLY,
  ENTITY_REPLY_PRIVATE,
} from '../constants/qdn';
import { loadFollowingList } from '../utils/followingStorageDB';
import { currentQortalAppName } from '../utils/hubLocation';
import {
  appMentionMarker,
  superLikeMentionMarker,
  torqSearchPrefix,
  websiteMentionMarker,
} from '../utils/mentionMarkers';
import { TORQ_APP_NAME } from '../utils/quitterCompat';
import { revSearchPrefix } from '../utils/revQdn';
import {
  revReplyAnswerMarker,
  revReplyMarker,
  revReplyMentionMarker,
  revReplyNotificationPrefix,
} from '../utils/revReplies';
import { superLikeAuthorMarker } from '../utils/superLikes';
import { afterStartup } from '../utils/startupSettled';
import { nameKey, TQC1_PREFIX, TQC1_SERVICE } from '../utils/tqc1';

declare const qortalRequest: (params: any) => Promise<any>;

/**
 * Every alert opens the copy of Torq that registered it (Torq, or a test copy
 * published under another name) and shows Torq's picture. Post alerts used to
 * name Quitter, so Hub showed Quitter's picture and opened Quitter.
 */
const appLink = (path: string) =>
  `qortal://APP/${currentQortalAppName()}/${path}`;
const ALERT_IMAGE = `/arbitrary/THUMBNAIL/${TORQ_APP_NAME}/qortal_avatar?async=true`;
const SERVICE_DOCUMENT = 'DOCUMENT';

const FOLLOWING_POSTS_NOTIFICATION_ID = (userName: string) =>
  `quitter-following-posts-${userName}`;
const REV_MENTION_NOTIFICATION_ID = (userName: string) =>
  `quitter-rev-mention-${userName}`;
const REV_REPLY_NOTIFICATION_ID = (userName: string) =>
  `quitter-rev-reply-${userName}`;
const REV_REPLY_ANSWER_NOTIFICATION_ID = (userName: string) =>
  `quitter-rev-reply-answer-${userName}`;
const REV_REPLY_MENTION_NOTIFICATION_ID = (userName: string) =>
  `quitter-rev-reply-mention-${userName}`;
const SUPER_LIKE_NOTIFICATION_ID = (userName: string) =>
  `quitter-superlike-${userName}`;
const SUPER_LIKE_MENTION_NOTIFICATION_ID = (userName: string) =>
  `quitter-superlike-mention-${userName}`;
const REPLY_MENTION_NOTIFICATION_ID = (userName: string) =>
  `quitter-reply-mention-${userName}`;
const GROUP_REPLY_NOTIFICATION_ID = (userName: string) =>
  `quitter-group-reply-${userName}`;
// By account: an app or website is the account's, whichever name is in use.
const APP_MENTION_NOTIFICATION_ID = (address: string) =>
  `quitter-app-mention-${address}`;
const WEBSITE_MENTION_NOTIFICATION_ID = (address: string) =>
  `quitter-website-mention-${address}`;
// Torq Standard comments, in Torq or any other app.
const COMMENT_REPLY_NOTIFICATION_ID = (userName: string) =>
  `torq-comment-reply-${userName}`;
const COMMENT_MENTION_NOTIFICATION_ID = (userName: string) =>
  `torq-comment-mention-${userName}`;

type NotificationMessage = Record<string, string>;

const MENTION_NOTIFICATION_MESSAGE: NotificationMessage = {
  en: '{name} mentioned you in a post',
  de: '{name} hat dich in einem Beitrag erwähnt',
  ar: 'ذكرك {name} في منشور',
  fi: '{name} mainitsi sinut julkaisussa',
  it: '{name} ti ha menzionato in un post',
  et: '{name} mainis sind postituses',
  ru: '{name} упомянул(а) вас в публикации',
  fr: '{name} vous a mentionné dans une publication',
  pt: '{name} mencionou-te numa publicação',
  es: '{name} te mencionó en una publicación',
  ja: '{name} が投稿であなたをメンションしました',
  zh: '{name} 在帖子中提到了你',
};

const REPLY_MENTION_NOTIFICATION_MESSAGE: NotificationMessage = {
  en: '{name} mentioned you in a reply',
  de: '{name} hat dich in einer Antwort erwähnt',
  ar: 'ذكرك {name} في رد',
  fi: '{name} mainitsi sinut vastauksessa',
  it: '{name} ti ha menzionato in una risposta',
  et: '{name} mainis sind vastuses',
  ru: '{name} упомянул(а) вас в ответе',
  fr: '{name} vous a mentionné dans une réponse',
  pt: '{name} mencionou-te numa resposta',
  es: '{name} te mencionó en una respuesta',
  ja: '{name} が返信であなたをメンションしました',
  zh: '{name} 在回复中提到了你',
};

const REV_MENTION_NOTIFICATION_MESSAGE: NotificationMessage = {
  en: '{name} mentioned you in a Rev',
  de: '{name} hat dich in einem Rev erwähnt',
  ar: 'ذكرك {name} في Rev',
  fi: '{name} mainitsi sinut Revissä',
  it: '{name} ti ha menzionato in un Rev',
  et: '{name} mainis sind Revis',
  ru: '{name} упомянул(а) вас в Rev',
  fr: '{name} vous a mentionné dans un Rev',
  pt: '{name} mencionou-te num Rev',
  es: '{name} te mencionó en un Rev',
  ja: '{name} が Rev であなたをメンションしました',
  zh: '{name} 在 Rev 中提到了你',
};

const REPLY_NOTIFICATION_MESSAGE: NotificationMessage = {
  en: '{name} replied to your post',
  de: '{name} hat auf deinen Beitrag geantwortet',
  ar: 'رد {name} على منشورك',
  fi: '{name} vastasi julkaisuusi',
  it: '{name} ha risposto al tuo post',
  et: '{name} vastas sinu postitusele',
  ru: '{name} ответил(а) на вашу публикацию',
  fr: '{name} a répondu à votre publication',
  pt: '{name} respondeu à tua publicação',
  es: '{name} respondió a tu publicación',
  ja: '{name} があなたの投稿に返信しました',
  zh: '{name} 回复了你的帖子',
};

const GROUP_REPLY_NOTIFICATION_MESSAGE: NotificationMessage = {
  en: '{name} replied to your group post',
  de: '{name} hat auf deinen Gruppenbeitrag geantwortet',
  ar: 'رد {name} على منشورك في المجموعة',
  fi: '{name} vastasi ryhmäjulkaisuusi',
  it: '{name} ha risposto al tuo post nel gruppo',
  et: '{name} vastas sinu grupipostitusele',
  ru: '{name} ответил(а) на вашу публикацию в группе',
  fr: '{name} a répondu à votre publication de groupe',
  pt: '{name} respondeu à tua publicação no grupo',
  es: '{name} respondió a tu publicación del grupo',
  ja: '{name} があなたのグループ投稿に返信しました',
  zh: '{name} 回复了你的群组帖子',
};

const COMMENT_REPLY_NOTIFICATION_MESSAGE: NotificationMessage = {
  en: '{name} replied to you',
  de: '{name} hat dir geantwortet',
  ar: 'رد عليك {name}',
  fi: '{name} vastasi sinulle',
  it: '{name} ti ha risposto',
  et: '{name} vastas sulle',
  ru: '{name} ответил(а) вам',
  fr: '{name} vous a répondu',
  pt: '{name} respondeu-te',
  es: '{name} te respondió',
  ja: '{name} があなたに返信しました',
  zh: '{name} 回复了你',
};

const COMMENT_MENTION_NOTIFICATION_MESSAGE: NotificationMessage = {
  en: '{name} mentioned you in a comment',
  de: '{name} hat dich in einem Kommentar erwähnt',
  ar: 'ذكرك {name} في تعليق',
  fi: '{name} mainitsi sinut kommentissa',
  it: '{name} ti ha menzionato in un commento',
  et: '{name} mainis sind kommentaaris',
  ru: '{name} упомянул(а) вас в комментарии',
  fr: '{name} vous a mentionné dans un commentaire',
  pt: '{name} mencionou-te num comentário',
  es: '{name} te mencionó en un comentario',
  ja: '{name} がコメントであなたをメンションしました',
  zh: '{name} 在评论中提到了你',
};

const REV_REPLY_NOTIFICATION_MESSAGE: NotificationMessage = {
  en: '{name} replied to your Rev',
  de: '{name} hat auf dein Rev geantwortet',
  ar: 'رد {name} على Rev الخاص بك',
  fi: '{name} vastasi Reviisi',
  it: '{name} ha risposto al tuo Rev',
  et: '{name} vastas sinu Revile',
  ru: '{name} ответил(а) на ваш Rev',
  fr: '{name} a répondu à votre Rev',
  pt: '{name} respondeu ao teu Rev',
  es: '{name} respondió a tu Rev',
  ja: '{name} があなたの Rev に返信しました',
  zh: '{name} 回复了你的 Rev',
};

const REV_REPLY_ANSWER_NOTIFICATION_MESSAGE: NotificationMessage = {
  en: '{name} replied to you on a Rev',
  de: '{name} hat dir bei einem Rev geantwortet',
  ar: 'رد عليك {name} في Rev',
  fi: '{name} vastasi sinulle Revissä',
  it: '{name} ti ha risposto su un Rev',
  et: '{name} vastas sulle Revis',
  ru: '{name} ответил(а) вам в Rev',
  fr: '{name} vous a répondu sur un Rev',
  pt: '{name} respondeu-te num Rev',
  es: '{name} te respondió en un Rev',
  ja: '{name} が Rev であなたに返信しました',
  zh: '{name} 在 Rev 中回复了你',
};

const REV_REPLY_MENTION_NOTIFICATION_MESSAGE: NotificationMessage = {
  en: '{name} mentioned you in a Rev reply',
  de: '{name} hat dich in einer Rev-Antwort erwähnt',
  ar: 'ذكرك {name} في رد على Rev',
  fi: '{name} mainitsi sinut Rev-vastauksessa',
  it: '{name} ti ha menzionato in una risposta a un Rev',
  et: '{name} mainis sind Revi vastuses',
  ru: '{name} упомянул(а) вас в ответе на Rev',
  fr: '{name} vous a mentionné dans une réponse à un Rev',
  pt: '{name} mencionou-te numa resposta a um Rev',
  es: '{name} te mencionó en una respuesta a un Rev',
  ja: '{name} が Rev への返信であなたをメンションしました',
  zh: '{name} 在 Rev 回复中提到了你',
};

const SUPER_LIKE_NOTIFICATION_MESSAGE: NotificationMessage = {
  en: '{name} SuperLiked your post',
  de: '{name} hat deinem Beitrag ein SuperLike geschickt',
  ar: 'أرسل {name} SuperLike إلى منشورك',
  fi: '{name} lähetti julkaisullesi SuperLiken',
  it: '{name} ha inviato un SuperLike al tuo post',
  et: '{name} saatis sinu postitusele SuperLike’i',
  ru: '{name} отправил(а) SuperLike вашей публикации',
  fr: '{name} a envoyé un SuperLike à votre publication',
  pt: '{name} enviou um SuperLike à tua publicação',
  es: '{name} envió un SuperLike a tu publicación',
  ja: '{name} があなたの投稿に SuperLike を送りました',
  zh: '{name} 给你的帖子发送了 SuperLike',
};

const SUPER_LIKE_MENTION_NOTIFICATION_MESSAGE: NotificationMessage = {
  en: '{name} mentioned you in a SuperLike',
  de: '{name} hat dich in einem SuperLike erwähnt',
  ar: 'ذكرك {name} في SuperLike',
  fi: '{name} mainitsi sinut SuperLikessa',
  it: '{name} ti ha menzionato in un SuperLike',
  et: '{name} mainis sind SuperLike’is',
  ru: '{name} упомянул(а) вас в SuperLike',
  fr: '{name} vous a mentionné dans un SuperLike',
  pt: '{name} mencionou-te num SuperLike',
  es: '{name} te mencionó en un SuperLike',
  ja: '{name} が SuperLike であなたをメンションしました',
  zh: '{name} 在 SuperLike 中提到了你',
};

const APP_MENTION_NOTIFICATION_MESSAGE: NotificationMessage = {
  en: '{name} mentioned your Q-App',
  de: '{name} hat deine Q-App erwähnt',
  ar: 'ذكر {name} تطبيقك Q-App',
  fi: '{name} mainitsi Q-Appisi',
  it: '{name} ha menzionato la tua Q-App',
  et: '{name} mainis sinu Q-Appi',
  ru: '{name} упомянул(а) ваше Q-App',
  fr: '{name} a mentionné votre Q-App',
  pt: '{name} mencionou a tua Q-App',
  es: '{name} mencionó tu Q-App',
  ja: '{name} があなたの Q-App をメンションしました',
  zh: '{name} 提到了你的 Q-App',
};

const WEBSITE_MENTION_NOTIFICATION_MESSAGE: NotificationMessage = {
  en: '{name} mentioned your website',
  de: '{name} hat deine Website erwähnt',
  ar: 'ذكر {name} موقعك',
  fi: '{name} mainitsi verkkosivustosi',
  it: '{name} ha menzionato il tuo sito web',
  et: '{name} mainis sinu veebisaiti',
  ru: '{name} упомянул(а) ваш сайт',
  fr: '{name} a mentionné votre site web',
  pt: '{name} mencionou o teu site',
  es: '{name} mencionó tu sitio web',
  ja: '{name} があなたのウェブサイトをメンションしました',
  zh: '{name} 提到了你的网站',
};

const FOLLOWING_POST_NOTIFICATION_MESSAGE: NotificationMessage = {
  en: '{name} posted',
  de: '{name} hat gepostet',
  ar: 'نشر {name}',
  fi: '{name} julkaisi',
  it: '{name} ha pubblicato',
  et: '{name} postitas',
  ru: '{name} опубликовал(а) запись',
  fr: '{name} a publié',
  pt: '{name} publicou',
  es: '{name} publicó',
  ja: '{name} が投稿しました',
  zh: '{name} 发布了帖子',
};

/**
 * Updates the "following posts" push notification to match the current follow list.
 * Call after follow/unfollow. Pass targetUserName and action to include or exclude
 * that user (no duplicates when adding). If the user has no followed users, or
 * hides posts from people they follow in Settings, removes the notification.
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

    const hidden = readFollowedPostNotificationsHidden();
    let followedNames = hidden
      ? []
      : (await loadFollowingList(userName)).map((u) => u.name);

    if (!hidden && targetUserName !== undefined && action === 'follow') {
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
            link: appLink('post/{name}/{identifier}'),
            image: ALERT_IMAGE,
            message: FOLLOWING_POST_NOTIFICATION_MESSAGE,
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
 * - mentions in replies
 * - mentions in Revs
 * - mentions in SuperLike messages
 * - posts and replies that open a Q-App or website the account publishes
 * - main posts from users they follow, unless hidden in Settings
 * - replies to their posts
 * - replies to their Revs
 * - SuperLikes on their posts and replies
 * The two Rev alerts are left out while Revs are off in Settings, and the
 * following-posts alert while posts from people you follow are hidden.
 * Changing either asks again: the alerts are added, then any that no longer
 * apply are removed by id.
 * Run once in Layout.
 */
export function useMentionNotificationRegistration() {
  const { auth, identifierOperations } = useGlobal();
  const notificationPermission = useAtomValue(notificationPermissionAtom);
  const revsHidden = useAtomValue(revsHiddenAtom);
  const followedPostsHidden = useAtomValue(followedPostNotificationsHiddenAtom);
  // Which settings the alerts Hub holds follow; null until asked and while asking.
  const requestedKeyRef = useRef<string | null>(null);

  useEffect(() => {
    const userName = auth?.name;
    const address = auth?.address;
    if (!notificationPermission || !userName || !identifierOperations) {
      return;
    }
    const withRevs = !revsHidden;
    const withFollowedPosts = !followedPostsHidden;
    // The address too: its Q-App and website alerts are the account's.
    const key = `revs:${withRevs};followed-posts:${withFollowedPosts};address:${address || ''}`;
    const requested = () => requestedKeyRef.current === key;
    if (requested()) return;

    let cancelled = false;

    const register = async () => {
      try {
        const hashedName = await identifierOperations.hashString(
          userName,
          EnumCollisionStrength.HIGH
        );
        if (cancelled || !hashedName) return;
        if (requested()) return;

        const prefix = await identifierOperations.buildSearchPrefix(
          ENTITY_POST,
          ENTITY_ROOT
        );
        if (cancelled) return;
        if (requested()) return;

        const replyPrefix = await identifierOperations.buildSearchPrefix(
          ENTITY_REPLY,
          ''
        );
        if (cancelled) return;
        if (requested()) return;

        // Replies to private group posts: encrypted, but marked the same.
        const groupReplyPrefix = await identifierOperations
          .buildSearchPrefix(ENTITY_REPLY_PRIVATE, '')
          .catch(() => null);
        if (cancelled) return;
        if (requested()) return;

        // Without its prefix, the Rev filter would match post mentions too.
        const revPrefix = withRevs
          ? await revSearchPrefix(identifierOperations).catch(() => null)
          : null;
        if (cancelled) return;
        if (requested()) return;

        // Every SuperLike starts with this, whatever post it is on.
        const superLikePrefix = await identifierOperations
          .hashString('superlike', EnumCollisionStrength.HIGH)
          .catch(() => null);
        if (cancelled) return;
        if (requested()) return;

        // Marks for the Q-Apps and websites this account publishes.
        const hashedAddress = address
          ? await identifierOperations
              .hashString(address, EnumCollisionStrength.HIGH)
              .catch(() => null)
          : null;
        if (cancelled) return;
        if (requested()) return;

        // Likewise, the Rev reply filter would match post replies.
        const revReplyPrefix = withRevs
          ? await revReplyNotificationPrefix(identifierOperations).catch(
              () => null
            )
          : null;
        if (cancelled) return;
        if (requested()) return;

        const followedUsers = withFollowedPosts
          ? await loadFollowingList(userName)
          : [];
        // A newer run, such as after Revs were turned off, asks instead.
        if (cancelled) return;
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
          message: NotificationMessage;
          filters: Record<string, unknown>;
        }> = [
          {
            notificationId: `quitter-mention-${userName}`,
            link: appLink('post/{name}/{identifier}'),
            image: ALERT_IMAGE,
            message: MENTION_NOTIFICATION_MESSAGE,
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
            link: appLink('post/{name}/{identifier}'),
            image: ALERT_IMAGE,
            message: REPLY_NOTIFICATION_MESSAGE,
            filters: {
              service: SERVICE_DOCUMENT,
              identifier: replyPrefix,
              description: replyDescription,
              excludeBlocked: true,
              mode: 'ALL' as const,
            },
          },
          {
            // The same mark as a post's. A reply doesn't mark the person it
            // answers: the reply alert above tells them.
            notificationId: REPLY_MENTION_NOTIFICATION_ID(userName),
            link: appLink('post/{name}/{identifier}'),
            image: ALERT_IMAGE,
            message: REPLY_MENTION_NOTIFICATION_MESSAGE,
            filters: {
              service: SERVICE_DOCUMENT,
              identifier: replyPrefix,
              description: mentionDescription,
              excludeBlocked: true,
              mode: 'ALL' as const,
            },
          },
          {
            // A SuperLike's message is a reply, with its own mark.
            notificationId: SUPER_LIKE_MENTION_NOTIFICATION_ID(userName),
            link: appLink('post/{name}/{identifier}'),
            image: ALERT_IMAGE,
            message: SUPER_LIKE_MENTION_NOTIFICATION_MESSAGE,
            filters: {
              service: SERVICE_DOCUMENT,
              identifier: replyPrefix,
              description: superLikeMentionMarker(hashedName),
              excludeBlocked: true,
              mode: 'ALL' as const,
            },
          },
        ];

        // Torq Standard comments that answer or mention you, in any app.
        // They open in Torq: under the post they answer, or on their own.
        const commentKey = await nameKey(userName);
        if (cancelled) return;
        notifications.push(
          {
            notificationId: COMMENT_REPLY_NOTIFICATION_ID(userName),
            link: appLink('post/{name}/{identifier}'),
            image: ALERT_IMAGE,
            message: COMMENT_REPLY_NOTIFICATION_MESSAGE,
            filters: {
              service: TQC1_SERVICE,
              identifier: TQC1_PREFIX,
              description: `~r:${commentKey}~`,
              excludeBlocked: true,
              mode: 'ALL' as const,
            },
          },
          {
            notificationId: COMMENT_MENTION_NOTIFICATION_ID(userName),
            link: appLink('post/{name}/{identifier}'),
            image: ALERT_IMAGE,
            message: COMMENT_MENTION_NOTIFICATION_MESSAGE,
            filters: {
              service: TQC1_SERVICE,
              identifier: TQC1_PREFIX,
              description: `~@:${commentKey}~`,
              excludeBlocked: true,
              mode: 'ALL' as const,
            },
          }
        );

        if (address && hashedAddress && prefix) {
          // Posts and replies alike: every Torq identifier starts this way.
          const torqPrefix = torqSearchPrefix(prefix);
          notifications.push(
            {
              notificationId: APP_MENTION_NOTIFICATION_ID(address),
              link: appLink('post/{name}/{identifier}'),
              image: ALERT_IMAGE,
              message: APP_MENTION_NOTIFICATION_MESSAGE,
              filters: {
                service: SERVICE_DOCUMENT,
                identifier: torqPrefix,
                description: appMentionMarker(hashedAddress),
                excludeBlocked: true,
                mode: 'ALL' as const,
              },
            },
            {
              notificationId: WEBSITE_MENTION_NOTIFICATION_ID(address),
              link: appLink('post/{name}/{identifier}'),
              image: ALERT_IMAGE,
              message: WEBSITE_MENTION_NOTIFICATION_MESSAGE,
              filters: {
                service: SERVICE_DOCUMENT,
                identifier: torqPrefix,
                description: websiteMentionMarker(hashedAddress),
                excludeBlocked: true,
                mode: 'ALL' as const,
              },
            }
          );
        }

        if (groupReplyPrefix) {
          notifications.push({
            notificationId: GROUP_REPLY_NOTIFICATION_ID(userName),
            link: appLink('post/{name}/{identifier}'),
            image: ALERT_IMAGE,
            message: GROUP_REPLY_NOTIFICATION_MESSAGE,
            filters: {
              service: SERVICE_DOCUMENT,
              identifier: groupReplyPrefix,
              description: replyDescription,
              excludeBlocked: true,
              mode: 'ALL' as const,
            },
          });
        }

        if (revPrefix) {
          notifications.push({
            notificationId: REV_MENTION_NOTIFICATION_ID(userName),
            link: appLink('rev/{name}/{identifier}'),
            image: ALERT_IMAGE,
            message: REV_MENTION_NOTIFICATION_MESSAGE,
            filters: {
              service: SERVICE_DOCUMENT,
              identifier: revPrefix,
              description: mentionDescription,
              excludeBlocked: true,
              mode: 'ALL' as const,
            },
          });
        }

        if (revReplyPrefix) {
          notifications.push({
            notificationId: REV_REPLY_NOTIFICATION_ID(userName),
            // Opens the reply's Rev with its replies showing, in this copy of Torq.
            link: appLink('rev-reply/{name}/{identifier}'),
            image: ALERT_IMAGE,
            message: REV_REPLY_NOTIFICATION_MESSAGE,
            filters: {
              service: SERVICE_DOCUMENT,
              identifier: revReplyPrefix,
              description: revReplyMarker(hashedName),
              excludeBlocked: true,
              mode: 'ALL' as const,
            },
          });
          // Replies on anyone's Rev that answer or @mention you.
          for (const [notificationId, message, description] of [
            [
              REV_REPLY_ANSWER_NOTIFICATION_ID(userName),
              REV_REPLY_ANSWER_NOTIFICATION_MESSAGE,
              revReplyAnswerMarker(hashedName),
            ],
            [
              REV_REPLY_MENTION_NOTIFICATION_ID(userName),
              REV_REPLY_MENTION_NOTIFICATION_MESSAGE,
              revReplyMentionMarker(hashedName),
            ],
          ] as const) {
            notifications.push({
              notificationId,
              link: appLink('rev-reply/{name}/{identifier}'),
              image: ALERT_IMAGE,
              message,
              filters: {
                service: SERVICE_DOCUMENT,
                identifier: revReplyPrefix,
                description,
                excludeBlocked: true,
                mode: 'ALL' as const,
              },
            });
          }
        }

        if (superLikePrefix) {
          notifications.push({
            notificationId: SUPER_LIKE_NOTIFICATION_ID(userName),
            // SuperLikes are Torq's own; the link opens the post they are on.
            link: appLink('superlike/{name}/{identifier}'),
            image: ALERT_IMAGE,
            message: SUPER_LIKE_NOTIFICATION_MESSAGE,
            filters: {
              service: SERVICE_DOCUMENT,
              identifier: superLikePrefix,
              description: superLikeAuthorMarker(hashedName),
              excludeBlocked: true,
              mode: 'ALL' as const,
            },
          });
        }

        if (followedNames && followedNames.length > 0) {
          notifications.push({
            notificationId: FOLLOWING_POSTS_NOTIFICATION_ID(userName),
            link: appLink('post/{name}/{identifier}'),
            image: ALERT_IMAGE,
            message: FOLLOWING_POST_NOTIFICATION_MESSAGE,
            filters: {
              service: SERVICE_DOCUMENT,
              identifier: prefix,
              excludeBlocked: true,
              mode: 'ALL' as const,
              names: followedNames,
            },
          });
        }
        // Hub merges an ADD into its list by alert id, so adding first leaves
        // the working alerts in place if Hub refuses it. A REMOVE without ids
        // would drop them all, so only alerts that no longer apply are named.
        const staleIds: string[] = [];
        if (!withRevs) {
          staleIds.push(
            REV_MENTION_NOTIFICATION_ID(userName),
            REV_REPLY_NOTIFICATION_ID(userName),
            REV_REPLY_ANSWER_NOTIFICATION_ID(userName),
            REV_REPLY_MENTION_NOTIFICATION_ID(userName)
          );
        }
        if (!followedNames) {
          staleIds.push(FOLLOWING_POSTS_NOTIFICATION_ID(userName));
        }

        // Unknown while asking, so a quick toggle back starts its own run.
        requestedKeyRef.current = null;
        await qortalRequest({
          action: 'NOTIFICATION_ADD',
          notifications,
        });
        if (cancelled) return;
        if (staleIds.length > 0) {
          await qortalRequest({
            action: 'NOTIFICATION_REMOVE',
            notificationIds: staleIds,
          });
          if (cancelled) return;
        }
        requestedKeyRef.current = key;
      } catch (err) {
        console.error('Failed to register notifications:', err);
        requestedKeyRef.current = null;
        if (!cancelled) {
          console.error('Failed to register notifications:', err);
        }
      }
    };

    // Asked on every open, so it waits until the open's first page of posts
    // is in.
    const cancelRegister = afterStartup(() => void register());

    return () => {
      cancelled = true;
      cancelRegister();
    };
  }, [
    notificationPermission,
    auth?.name,
    auth?.address,
    identifierOperations,
    revsHidden,
    followedPostsHidden,
  ]);
}
