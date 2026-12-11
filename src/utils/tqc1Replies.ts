/**
 * Torq Standard comments (tqc1) on Torq posts, read as replies.
 *
 * Every comment in a conversation is in one thread, named by the
 * conversation's first post: `DOCUMENT:{name}\n{identifier}`. A comment's P
 * says where it goes: `0` under that post, a comment's C under that comment,
 * and the key of an older Torq reply (foreignParentKey) under that reply.
 * Torq lists them in its threads next to its DOCUMENT replies, so counts,
 * previews and the conversation page show them the same way.
 *
 * Which conversation a post or reply belongs to is learnt as Torq lists them:
 * a first post is known from the feed or its page, and every reply listed
 * under a known post joins that post's conversation.
 */
import type { QortalMetadata } from 'qapp-core';
import type { FetchedPublish } from './fetchPublishJson';
import {
  buildTree,
  foreignParentKey,
  parseCommentIdentifier,
  subjectFromRecordBody,
  subjectFromRows,
  subjectIdentifier,
  threadKey,
  tqc1Subjects,
  TQC1_SERVICE,
  type Tqc1Body,
  type Tqc1Id,
  type Tqc1Media,
  type Tqc1Node,
  type Tqc1Row,
} from './tqc1';
import { fetchThreadRows, fetchTqc1Body, peekThreadRows } from './tqc1Qdn';
import { isQTubeSubject } from './qtubeShareLinks';

declare const qortalRequest: (
  params: Record<string, unknown>
) => Promise<unknown>;

export interface ConversationPost {
  name: string;
  identifier: string;
}

export interface Tqc1ReplyMeta {
  name: string;
  identifier: string;
  created: number;
  updated?: number;
}

interface Placement {
  /** None for a comment in another app's thread, shown on its own. */
  parent: ConversationPost | null;
  /** COMMENT when the parent is a comment too. */
  parentService: 'DOCUMENT' | 'COMMENT';
  node: Tqc1Node;
  /** What a comment in another app's thread is about, as a link. */
  itemLink?: string;
  /** A Q-Tube video it is about: shown with it, as a post's video is. */
  itemVideo?: { name: string; identifier: string };
  /** What it is about, in words, for a Q-Tube item. */
  about?: string;
}

const MAX_KEPT = 5000;
/** Media links a reply shows at most. */
const MAX_MEDIA = 8;
/** Older replies checked against an answer's key when its page opens. */
const MAX_KEY_CHECKS = 300;

/** Each post or reply's conversation: its first post. */
const conversations = new Map<string, ConversationPost>();
/** Authors of the posts and replies listed, for an older reply's key. */
const authors = new Map<string, string>();
/** Where each comment listed so far goes, and what it says. */
const placements = new Map<string, Placement>();
/** Each first post's thread key, and back. */
const threadKeys = new Map<string, string>();
const threadPosts = new Map<string, ConversationPost>();

function keep<K, V>(map: Map<K, V>, key: K, value: V) {
  map.delete(key);
  map.set(key, value);
  if (map.size > MAX_KEPT) {
    const oldest = map.keys().next();
    if (!oldest.done) map.delete(oldest.value);
  }
}

const sameName = (a: string, b: string) => a.toLowerCase() === b.toLowerCase();

/** The subject of a conversation's thread. */
export const torqPostSubject = (post: ConversationPost) =>
  tqc1Subjects.qdn('DOCUMENT', post.name, post.identifier);

export const isTqc1Reply = (identifier: unknown) =>
  parseCommentIdentifier(identifier) !== null;

/** The thread key of a conversation, from its first post. */
export async function conversationThreadKey(
  post: ConversationPost
): Promise<string> {
  const known = threadKeys.get(post.identifier);
  if (known) return known;
  const S = await threadKey(torqPostSubject(post));
  keep(threadKeys, post.identifier, S);
  keep(threadPosts, S, post);
  return S;
}

/**
 * A conversation's first post: a post on the feed that isn't a reply, or the
 * first post of an open conversation. Group posts are left out: their
 * replies are encrypted, which comments can't be.
 */
export function rememberConversationRoot(name: string, identifier: string) {
  if (!name || !identifier) return;
  keep(conversations, identifier, { name, identifier });
  keep(authors, identifier, name);
}

/** Replies listed under a post join its conversation. */
export function rememberReplyChildren(
  parentId: string,
  replies: Array<{ name?: string; identifier?: string }>
) {
  const root = conversations.get(parentId);
  if (!root) return;
  for (const reply of replies) {
    const identifier = reply.identifier?.trim();
    if (!identifier || identifier === root.identifier) continue;
    keep(conversations, identifier, root);
    if (reply.name) keep(authors, identifier, reply.name);
  }
}

/** Whether replies under this post may include comments. */
export const knowsConversationOf = (identifier: string) =>
  conversations.has(identifier);

/**
 * True when this post's thread is here and holds no comments, so its reply
 * list can be stored at once, without waiting for a search.
 */
export function hasNoTqc1Replies(identifier: string): boolean {
  const root = conversations.get(identifier);
  if (!root) return true;
  const S = threadKeys.get(root.identifier);
  const rows = S ? peekThreadRows(S) : undefined;
  return Boolean(
    rows && !rows.some((row) => parseCommentIdentifier(row.identifier))
  );
}

type Children = {
  nodes: Tqc1Node[];
  parentService: Placement['parentService'];
};

async function childrenOf(
  parentId: string,
  root: ConversationPost,
  S: string,
  rows: Tqc1Row[]
): Promise<Children> {
  const owner = { owner: root.name };
  if (parentId === root.identifier) {
    const tree = buildTree(rows, S, owner);
    // Comments whose parent isn't in this thread are placed under it.
    return {
      nodes: tree.comments.filter((node) => node.P === '0'),
      parentService: 'DOCUMENT',
    };
  }
  const id = parseCommentIdentifier(parentId);
  if (id) {
    if (id.S !== S) return { nodes: [], parentService: 'COMMENT' };
    const node = buildTree(rows, S, owner).byC.get(id.C);
    const author = authors.get(parentId);
    const same =
      node?.identifier === parentId && (!author || sameName(author, node.name));
    return { nodes: same ? node.replies : [], parentService: 'COMMENT' };
  }
  const author = authors.get(parentId);
  if (!author) return { nodes: [], parentService: 'DOCUMENT' };
  const key = await foreignParentKey('DOCUMENT', author, parentId);
  const tree = buildTree(rows, S, { ...owner, foreignParents: new Set([key]) });
  return {
    nodes: tree.foreignAnswers.get(key) || [],
    parentService: 'DOCUMENT',
  };
}

/**
 * The comments that answer this post or reply, as reply list rows, for a
 * post whose conversation is known. One search per conversation, shared.
 */
export async function tqc1RepliesUnder(
  parentId: string
): Promise<Tqc1ReplyMeta[]> {
  const root = conversations.get(parentId);
  if (!root) return [];
  const S = await conversationThreadKey(root);
  const rows = await fetchThreadRows(S);
  if (!rows.some((row) => parseCommentIdentifier(row.identifier))) return [];
  const { nodes, parentService } = await childrenOf(parentId, root, S, rows);
  const parent = {
    name:
      parentId === root.identifier
        ? root.name
        : authors.get(parentId) || root.name,
    identifier: parentId,
  };
  const listed: Tqc1ReplyMeta[] = [];
  for (const node of nodes) {
    // The post's author hid it, or its author deleted it.
    if (node.deleted || node.hiddenByOwner) continue;
    keep(placements, node.identifier, { parent, parentService, node });
    keep(conversations, node.identifier, root);
    keep(authors, node.identifier, node.name);
    listed.push({
      name: node.name,
      identifier: node.identifier,
      created: node.created,
      ...(node.updated ? { updated: node.updated } : {}),
    });
  }
  return listed;
}

const registeredNames = new Map<string, Promise<string>>();

/** A name as registered: subjects keep names in lower case. */
function registeredName(name: string): Promise<string> {
  const key = name.toLowerCase();
  let pending = registeredNames.get(key);
  if (!pending) {
    pending = fetch(`/names/${encodeURIComponent(key)}`)
      .then(async (response) => {
        if (!response.ok) return name;
        const data = (await response.json()) as { name?: unknown };
        return typeof data.name === 'string' && sameName(data.name, name)
          ? data.name
          : name;
      })
      .catch(() => name);
    keep(registeredNames, key, pending);
  }
  return pending;
}

/** `DOCUMENT:{name}\n{identifier}`: the Torq post a thread is about. */
function postOfSubject(subject: string | null): ConversationPost | null {
  const match = /^DOCUMENT:([^\n]+)\n(\S+)$/.exec(subject || '');
  // A Q-Tube video is a document too, but not a post.
  if (!match || isQTubeSubject(subject)) return null;
  const identifier = match[2];
  // The subject keeps the name in lower case; a post seen already has it as written.
  const known = conversations.get(identifier);
  return known?.identifier === identifier
    ? known
    : { name: match[1], identifier };
}

/** Any name's subject record, when the search's descriptions leave it out. */
async function subjectFromRecord(
  S: string,
  rows: Tqc1Row[]
): Promise<string | null> {
  const records = rows.filter((row) => row.identifier === subjectIdentifier(S));
  for (const record of records.slice(0, 3)) {
    try {
      const raw = await qortalRequest({
        action: 'FETCH_QDN_RESOURCE',
        service: TQC1_SERVICE,
        name: record.name,
        identifier: record.identifier,
      });
      let subject = await subjectFromRecordBody(raw, S);
      if (!subject && typeof raw === 'string') {
        try {
          const bytes = Uint8Array.from(atob(raw.trim()), (ch) =>
            ch.charCodeAt(0)
          );
          subject = await subjectFromRecordBody(
            new TextDecoder().decode(bytes),
            S
          );
        } catch {
          // Not base64 either.
        }
      }
      if (subject) return subject;
    } catch {
      // The next record may answer.
    }
  }
  return null;
}

/** The older Torq reply an answer's key names, among the replies listed. */
async function replyWithKey(
  root: ConversationPost,
  key: string
): Promise<ConversationPost | null> {
  let checked = 0;
  for (const [identifier, conversation] of conversations) {
    if (conversation.identifier !== root.identifier) continue;
    if (identifier === root.identifier || isTqc1Reply(identifier)) continue;
    const author = authors.get(identifier);
    if (!author) continue;
    if ((await foreignParentKey('DOCUMENT', author, identifier)) === key) {
      return { name: author, identifier };
    }
    checked += 1;
    if (checked >= MAX_KEY_CHECKS) break;
  }
  return null;
}

/**
 * Where a comment goes when nothing has listed it yet, as when its own page
 * opens from a link: its thread's subject names the first post, and P its
 * parent. An answer to an older reply Torq hasn't seen goes under the post.
 */
async function locate(id: Tqc1Id, identifier: string) {
  const rows = await fetchThreadRows(id.S);
  // A thread Torq already knows needs no subject record.
  const known = threadPosts.get(id.S);
  const subject = known
    ? null
    : ((await subjectFromRows(rows, id.S)) ??
      (await subjectFromRecord(id.S, rows)));
  let root = known ?? postOfSubject(subject);
  if (!root) {
    return subject ? await onItsOwn(id, identifier, rows, subject) : null;
  }
  if (!conversations.has(root.identifier)) {
    root = {
      name: await registeredName(root.name),
      identifier: root.identifier,
    };
    rememberConversationRoot(root.name, root.identifier);
  }
  // The subject was checked against S.
  keep(threadKeys, root.identifier, id.S);
  keep(threadPosts, id.S, root);
  const tree = buildTree(rows, id.S, { owner: root.name });
  const node = tree.byC.get(id.C);
  if (!node || node.identifier !== identifier) return null;
  let parentId = root.identifier;
  if (id.P !== '0') {
    const parent = tree.byC.get(id.P);
    if (parent) {
      parentId = parent.identifier;
      keep(conversations, parent.identifier, root);
      keep(authors, parent.identifier, parent.name);
    } else {
      const older = await replyWithKey(root, id.P);
      if (older) parentId = older.identifier;
    }
  }
  if (parentId !== root.identifier || id.P === '0') {
    await tqc1RepliesUnder(parentId);
  }
  const placed = placements.get(identifier);
  if (placed) return placed;
  // Its parent is gone or unknown: shown as an answer to the first post.
  const placement: Placement = {
    parent: root,
    parentService: 'DOCUMENT',
    node,
  };
  keep(placements, identifier, placement);
  keep(conversations, identifier, root);
  keep(authors, identifier, node.name);
  return placement;
}

/** A link to what a thread is about, for the subjects that have one. */
function subjectLink(subject: string): string | undefined {
  const qdn = /^([A-Z][A-Z0-9_]*):([^\n]+)(?:\n(.+))?$/.exec(subject);
  if (qdn) {
    const [, service, name, identifier] = qdn;
    const path = [name, ...(identifier ? [identifier] : [])]
      .map(encodeURIComponent)
      .join('/');
    return `qortal://${service}/${path}`;
  }
  const app = /^app:([^:]+):/.exec(subject);
  return app ? `qortal://APP/${encodeURIComponent(app[1])}` : undefined;
}

/**
 * A comment in another app's thread, such as on your video, opened from an
 * alert: shown on its own, with what it is about under it.
 */
async function onItsOwn(
  id: Tqc1Id,
  identifier: string,
  rows: Tqc1Row[],
  subject: string
): Promise<Placement | null> {
  const node = buildTree(rows, id.S).byC.get(id.C);
  if (!node || node.identifier !== identifier) return null;
  // Q-Tube's items show as their cards, a video with its player.
  const qtube = isQTubeSubject(subject)
    ? await import('./qtubeSubjects')
        .then(async (module) => {
          const item = await module.qtubeSubjectItem(subject);
          return item ? { item, about: module.qtubeSubjectLabel(item) } : null;
        })
        .catch(() => null)
    : null;
  const item = qtube?.item;
  const placement: Placement = {
    parent: null,
    parentService: 'DOCUMENT',
    node,
    itemLink: item?.link ?? subjectLink(subject),
    ...(item?.video ? { itemVideo: item.video } : {}),
    ...(qtube ? { about: qtube.about } : {}),
  };
  keep(placements, identifier, placement);
  return placement;
}

/** A comment's pictures and files, as links Torq shows in a post. */
function mediaLinks(media: Tqc1Media[] | undefined, author: string): string[] {
  if (!Array.isArray(media)) return [];
  const links: string[] = [];
  for (const item of media) {
    if (links.length >= MAX_MEDIA) break;
    const service = String(item?.service || '')
      .trim()
      .toUpperCase();
    const identifier = String(item?.identifier || '').trim();
    const name = String(item?.name || author).trim();
    if (!/^[A-Z_]+$/.test(service) || !identifier || !name) continue;
    if (service === 'IMAGE') {
      const params = new URLSearchParams({ name, identifier, service });
      const mimeType = String(item?.mimeType || '').toLowerCase();
      if (mimeType.startsWith('image/')) params.set('mimeType', mimeType);
      links.push(`qortal://use-embed/IMAGE?${params.toString()}`);
    } else {
      links.push(
        `qortal://${service}/${encodeURIComponent(name)}/${encodeURIComponent(identifier)}`
      );
    }
  }
  return links;
}

function replyPost(place: Placement, body: Tqc1Body | null) {
  const { node, parent, parentService, itemLink, itemVideo } = place;
  let text = String(body?.text ?? node.text ?? '').trim();
  // Only the start of a long text is in the description.
  if (!body && node.needsBody && !node.hasMedia && text) text = `${text}…`;
  const links = [
    ...mediaLinks(body?.media, node.name),
    ...(itemLink ? [itemLink] : []),
  ];
  return {
    text: [text, ...links].filter(Boolean).join('\n\n'),
    timestamp: node.created,
    name: node.name,
    ...(itemVideo
      ? {
          videos: [
            {
              name: itemVideo.name,
              identifier: itemVideo.identifier,
              service: 'DOCUMENT',
              display: 'card' as const,
            },
          ],
        }
      : {}),
    ...(parent
      ? {
          location: {
            name: parent.name,
            identifier: parent.identifier,
            service: parentService,
          },
        }
      : {}),
  };
}

const NOT_FOUND: FetchedPublish = {
  hasResource: false,
  resource: null,
  error: null,
};

/**
 * A comment as a Torq reply, in the shape of a downloaded post: its text
 * from the description when all of it fits there, its body otherwise.
 */
export async function fetchTqc1ReplyPublish(ref: {
  name: string;
  identifier: string;
}): Promise<FetchedPublish> {
  const id = parseCommentIdentifier(ref.identifier);
  if (!id) return NOT_FOUND;
  try {
    const place =
      placements.get(ref.identifier) ?? (await locate(id, ref.identifier));
    if (!place || !sameName(place.node.name, ref.name)) return NOT_FOUND;
    const { node } = place;
    if (node.deleted) return NOT_FOUND;
    let body: Tqc1Body | null = null;
    if (node.needsBody) {
      body = await fetchTqc1Body(node.name, node.identifier);
      // Nothing to show yet: the thread waits for it and asks again.
      if (!body && !node.text) {
        return { hasResource: true, resource: null, error: null };
      }
    }
    return {
      hasResource: true,
      resource: {
        qortalMetadata: {
          name: node.name,
          identifier: node.identifier,
          service: TQC1_SERVICE,
          created: node.created,
          ...(node.updated ? { updated: node.updated } : {}),
        } as unknown as QortalMetadata,
        data: replyPost(place, body),
      },
      error: null,
    };
  } catch {
    return { hasResource: null, resource: null, error: null };
  }
}

/**
 * What a comment is about, in words, when it is on one of Q-Tube's items:
 * "On “Project Hail Mary” on Q-Tube". Null for a comment on a Torq post.
 */
export async function tqc1CommentAbout(ref: {
  name: string;
  identifier: string;
}): Promise<string | null> {
  const id = parseCommentIdentifier(ref.identifier);
  if (!id) return null;
  try {
    const place =
      placements.get(ref.identifier) ?? (await locate(id, ref.identifier));
    return place?.about ?? null;
  } catch {
    return null;
  }
}

/** Tests: forget every conversation. */
export function resetTqc1Replies() {
  conversations.clear();
  authors.clear();
  placements.clear();
  threadKeys.clear();
  threadPosts.clear();
  registeredNames.clear();
}
