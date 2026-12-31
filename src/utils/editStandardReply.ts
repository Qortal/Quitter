/**
 * Editing your own replies that live outside Torq's DOCUMENT posts: Torq
 * Standard comments (tqc1), and the Q-Tube comments and SuperLikes a post
 * that carries a Q-Tube video lists as its replies. Only the words change.
 * Each is published again under the same name and identifier, with the
 * rest of its file and its search details as they were: a SuperLike keeps
 * the payment it names, so it still counts.
 */
import { SUPER_LIKE_BASE } from '../constants/qdn';
import { commentHashtags } from './carriedReplies';
import { mentionedNames } from './mentionMarkers';
import { olderCommentText } from './olderComments';
import { rememberQTubeSuperLikeMessage } from './qtubeStats';
import { parseCommentIdentifier } from './tqc1';
import {
  deleteTqc1Comment,
  editTqc1CommentText,
  fetchTqc1Body,
  utf8ToBase64,
} from './tqc1Qdn';
import {
  isBroughtReply,
  rememberDeletedReply,
  rememberEditedReply,
} from './tqc1Replies';

declare const qortalRequest: (
  params: Record<string, unknown>
) => Promise<unknown>;

/** Q-Tube keeps a SuperLike's message to this many characters. */
const SUPER_LIKE_MESSAGE_MAX = 500;
/** Q-Tube won't publish a comment longer than this. */
export const QTUBE_COMMENT_MAX = 200;

/** The most characters a reply of this kind may hold, if there is a limit. */
export const standardReplyMaxLength = (kind: StandardReplyKind | null) =>
  kind === 'qtube-superlike'
    ? SUPER_LIKE_MESSAGE_MAX
    : kind === 'qtube-comment'
      ? QTUBE_COMMENT_MAX
      : undefined;

/**
 * Only Torq Standard comments can be deleted: Q-Tube's older comments have
 * no way to say so that Q-Tube understands, and deleting a SuperLike's
 * message would take its payment's proof with it.
 */
export const canDeleteStandardReply = (identifier: unknown) =>
  standardReplyKind(identifier) === 'comment';

export type StandardReplyKind = 'comment' | 'qtube-comment' | 'qtube-superlike';

export function standardReplyKind(
  identifier: unknown
): StandardReplyKind | null {
  if (parseCommentIdentifier(identifier)) return 'comment';
  if (!isBroughtReply(identifier)) return null;
  return String(identifier).startsWith(SUPER_LIKE_BASE)
    ? 'qtube-superlike'
    : 'qtube-comment';
}

const sameName = (a: string, b: string) => a.toLowerCase() === b.toLowerCase();

interface BlogCommentRow {
  name?: string;
  identifier?: string;
  metadata?: {
    title?: string | null;
    description?: string | null;
    tags?: string[] | null;
  } | null;
}

async function blogCommentRow(
  name: string,
  identifier: string
): Promise<BlogCommentRow | null> {
  const query = new URLSearchParams({
    service: 'BLOG_COMMENT',
    identifier,
    name,
    exactmatchnames: 'true',
    includemetadata: 'true',
    mode: 'ALL',
    limit: '20',
  });
  const response = await fetch(`/arbitrary/resources/search?${query}`);
  if (!response.ok) return null;
  const rows = (await response.json()) as unknown;
  if (!Array.isArray(rows)) return null;
  return (
    (rows as BlogCommentRow[]).find(
      (row) =>
        row.identifier === identifier && sameName(String(row.name || ''), name)
    ) ?? null
  );
}

async function blogCommentBody(
  name: string,
  identifier: string
): Promise<string> {
  const response = await fetch(
    `/arbitrary/BLOG_COMMENT/${encodeURIComponent(name)}/${encodeURIComponent(identifier)}`
  );
  if (!response.ok)
    throw new Error('That comment could not be read. Try again.');
  return response.text();
}

const asObject = (raw: string): Record<string, unknown> | null => {
  try {
    const value = JSON.parse(raw.trim()) as unknown;
    return value && typeof value === 'object' && !Array.isArray(value)
      ? (value as Record<string, unknown>)
      : null;
  } catch {
    return null;
  }
};

/** The words of your reply as they are now, for the edit box. */
export async function loadStandardReplyText(ref: {
  name: string;
  identifier: string;
}): Promise<string> {
  const kind = standardReplyKind(ref.identifier);
  if (kind === 'comment') {
    const body = await fetchTqc1Body(ref.name, ref.identifier);
    if (!body) throw new Error('That comment could not be read. Try again.');
    return body.text;
  }
  if (!kind) throw new Error('This reply is edited as a post.');
  const raw = await blogCommentBody(ref.name, ref.identifier);
  if (kind === 'qtube-superlike') {
    const comment = asObject(raw)?.comment;
    return typeof comment === 'string' ? comment.trim() : '';
  }
  return olderCommentText(raw);
}

/** The new file of a Q-Tube comment or SuperLike: the same, with new words. */
export function rewriteBlogComment(
  kind: 'qtube-comment' | 'qtube-superlike',
  raw: string,
  text: string
): string {
  const body = asObject(raw);
  if (kind === 'qtube-superlike') {
    if (!body) throw new Error('That SuperLike could not be read. Try again.');
    return JSON.stringify({
      ...body,
      comment: text.slice(0, SUPER_LIKE_MESSAGE_MAX),
    });
  }
  if (body && typeof body.comment === 'string') {
    return JSON.stringify({ ...body, comment: text });
  }
  if (body && typeof body.text === 'string') {
    return JSON.stringify({ ...body, text });
  }
  return text;
}

/** Publishes the new words of your reply; the words saved, as shown. */
export async function saveStandardReplyText(input: {
  myName: string;
  identifier: string;
  text: string;
}): Promise<string> {
  const kind = standardReplyKind(input.identifier);
  const words = input.text.trim();
  if (!kind) throw new Error('This reply is edited as a post.');
  if (!words && kind !== 'qtube-superlike') {
    throw new Error('A reply needs some words.');
  }
  if (kind === 'qtube-comment' && words.length > QTUBE_COMMENT_MAX) {
    throw new Error(
      `Q-Tube keeps comments to ${QTUBE_COMMENT_MAX} characters.`
    );
  }
  if (kind === 'comment') {
    // Another app reads `@name`; Torq writes mentions `@{name}` too.
    const text = words.replace(/@\{([^}]+)\}/g, '@$1');
    await editTqc1CommentText({
      myName: input.myName,
      identifier: input.identifier,
      text,
      mentions: [
        ...new Set(mentionedNames(words).map((name) => name.trim())),
      ].slice(0, 3),
      tags: commentHashtags(text),
    });
    rememberEditedReply(input.identifier, text);
    return text;
  }

  // A SuperLike's file names its payment, and its search details say who
  // was paid: both must stay, or it stops counting.
  const row = await blogCommentRow(input.myName, input.identifier);
  if (!row) throw new Error('That reply could not be found. Try again.');
  const raw = await blogCommentBody(input.myName, input.identifier);
  const text =
    kind === 'qtube-superlike' ? words.slice(0, SUPER_LIKE_MESSAGE_MAX) : words;
  const content = rewriteBlogComment(kind, raw, text);
  const metadata = row.metadata || {};
  const tags = (metadata.tags || []).slice(0, 5);
  await qortalRequest({
    action: 'PUBLISH_QDN_RESOURCE',
    name: input.myName,
    service: 'BLOG_COMMENT',
    identifier: input.identifier,
    data64: utf8ToBase64(content),
    ...(metadata.title ? { title: metadata.title } : {}),
    ...(metadata.description ? { description: metadata.description } : {}),
    ...Object.fromEntries(tags.map((tag, index) => [`tag${index + 1}`, tag])),
    ...(kind === 'qtube-superlike'
      ? { filename: 'superlike_metadata.json' }
      : {}),
  });
  if (kind === 'qtube-superlike') {
    rememberQTubeSuperLikeMessage(input.myName, input.identifier, text);
  }
  rememberEditedReply(input.identifier, text);
  return text;
}

/** Deletes your Torq Standard comment, as the standard says: in every app. */
export async function deleteStandardReply(input: {
  myName: string;
  identifier: string;
  created: number;
}): Promise<void> {
  if (!canDeleteStandardReply(input.identifier)) {
    throw new Error('Only Torq Standard comments can be deleted here.');
  }
  await deleteTqc1Comment({
    myName: input.myName,
    identifier: input.identifier,
    created: input.created,
  });
  rememberDeletedReply(input.identifier);
}
