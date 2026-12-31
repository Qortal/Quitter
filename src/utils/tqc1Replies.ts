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
 *
 * A post can also carry an item's conversation (utils/postConversation): a
 * video's, say. The item's thread is then listed under the post too, and for
 * a Q-Tube video so are Q-Tube's older comments and its SuperLikes, each
 * with its answers. Those are "brought" replies: BLOG_COMMENTs, read only.
 */
import type { QortalMetadata } from 'qapp-core';
import type { FetchedPublish } from './fetchPublishJson';
import {
  buildTree,
  foreignParentKey,
  parseCommentIdentifier,
  readBodyTip,
  subjectFromRecordBody,
  subjectFromRows,
  subjectIdentifier,
  subjectPublisher,
  threadKey,
  tipsAgree,
  tqc1Subjects,
  TQC1_SERVICE,
  type Tqc1Body,
  type Tqc1Id,
  type Tqc1Media,
  type Tqc1Node,
  type Tqc1Row,
} from './tqc1';
import {
  fetchThreadRows,
  fetchTqc1Body,
  otherAppOf,
  peekThreadRows,
  withOwnerBody,
} from './tqc1Qdn';
import { isQTubeSubject } from './qtubeShareLinks';
import {
  carriedQTubeVideo,
  type CarriedConversation,
  type CarriedQTubeVideo,
} from './postConversation';
// Q-Tube's own parts load only for a post that carries a video.
import type { OlderComment, OlderThread } from './olderComments';
import { writtenInLink } from './writtenInLink';
import { inlineAppLinksIn } from './appMentions';
import type { QTubeSuperLike } from './qtubeStats';
import { COMMENT_BASE, SUPER_LIKE_BASE } from '../constants/qdn';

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

type ParentService = 'DOCUMENT' | 'COMMENT' | 'BLOG_COMMENT';

interface Placement {
  /**
   * None for a comment in another app's thread, shown on its own, and for
   * one on an item a post carries: it goes under whichever post lists it.
   */
  parent: ConversationPost | null;
  /** COMMENT when the parent is a comment too, BLOG_COMMENT for a brought one. */
  parentService: ParentService;
  node: Tqc1Node;
  /** Who the thread's tips go to: its subject's publisher, when it has one. */
  publisher: string | null;
  /** Its thread's subject: where a comment written in another app opens. */
  subject: string;
  /** The subject's name as registered, when the publisher's isn't known. */
  subjectName?: string;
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

/** The item's conversation a post carries, by the post's identifier. */
interface CarriedThread {
  subject: string;
  publisher: string | null;
  /** The item's thread key, once worked out. */
  S: string | null;
  qtube: CarriedQTubeVideo | null;
}
const carriedThreads = new Map<string, CarriedThread>();

/** A Q-Tube comment or SuperLike listed as a reply, read only. */
interface BroughtItem {
  kind: 'older' | 'superlike';
  name: string;
  identifier: string;
  created: number;
  updated: number | null;
  /** None at the top, under whichever post lists it. */
  parent: ConversationPost | null;
  parentService: ParentService;
  /** The thread of the video it is on, and who published that video. */
  subject: string;
  publisher: string | null;
  /** A SuperLike's amount and message, and who it paid. */
  amount?: number;
  message?: string;
  recipient?: string;
  /**
   * The video it is on, for the first of a chain opened from an alert with
   * no post around it: shown with it, as a comment on its own shows it.
   */
  itemLink?: string;
  itemVideo?: { name: string; identifier: string };
}
const broughtItems = new Map<string, BroughtItem>();
/** foreignParentKey of each brought item, worked out once. */
const broughtKeys = new Map<string, Promise<string>>();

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

/** A Q-Tube comment or SuperLike, as a post that carries its video lists it. */
export const isBroughtReply = (identifier: unknown) =>
  typeof identifier === 'string' &&
  (identifier.startsWith(COMMENT_BASE) ||
    identifier.startsWith(SUPER_LIKE_BASE));

/** The QDN service of a reply Torq lists, from its identifier. */
export const replyServiceOf = (identifier: unknown) =>
  isTqc1Reply(identifier)
    ? TQC1_SERVICE
    : isBroughtReply(identifier)
      ? 'BLOG_COMMENT'
      : 'DOCUMENT';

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
export function rememberConversationRoot(
  name: string,
  identifier: string,
  /** What the post carries, from its body: undefined leaves it as known. */
  carried?: CarriedConversation | null
) {
  if (!name || !identifier) return;
  // Another app's comment is never a first post here.
  if (isBroughtReply(identifier)) return;
  keep(conversations, identifier, { name, identifier });
  keep(authors, identifier, name);
  if (carried === undefined) return;
  const before = carriedThreads.get(identifier);
  const subject = carried?.subject?.trim();
  if (!subject) {
    if (before) carriedThreads.delete(identifier);
    return;
  }
  if (before?.subject === subject) return;
  const publisher = carried?.publisher?.trim() || null;
  keep(carriedThreads, identifier, {
    subject,
    publisher,
    S: null,
    qtube: carriedQTubeVideo({ subject, publisher }),
  });
}

/** The subject of the conversation a post carries, '' for none. */
export const carriedSubjectOf = (identifier: string) =>
  carriedThreads.get(identifier)?.subject ?? '';

/** The conversation a post carries, as its body said; null for none. */
export function carriedConversationOf(
  identifier: string
): (CarriedConversation & { qtube: CarriedQTubeVideo | null }) | null {
  const carried = carriedThreads.get(identifier);
  return carried
    ? {
        subject: carried.subject,
        publisher: carried.publisher,
        qtube: carried.qtube,
      }
    : null;
}

/**
 * Where a reply written under this post or reply goes when it belongs in a
 * carried item's thread, or null for an ordinary Torq reply.
 */
export function carriedReplyTarget(parentId: string): {
  subject: string;
  publisher: string | null;
  /** Who the reply answers: the item's publisher for a reply to the post. */
  parent:
    | { kind: 'post'; poster: string }
    | { kind: 'comment'; C: string; name: string }
    | { kind: 'foreign'; service: string; name: string; identifier: string };
} | null {
  const root = conversations.get(parentId);
  const carried = root ? carriedThreads.get(root.identifier) : undefined;
  if (!root || !carried) return null;
  const base = { subject: carried.subject, publisher: carried.publisher };
  if (parentId === root.identifier) {
    return { ...base, parent: { kind: 'post', poster: root.name } };
  }
  const brought = broughtItems.get(parentId);
  if (brought) {
    return {
      ...base,
      parent: {
        kind: 'foreign',
        service: 'BLOG_COMMENT',
        name: brought.name,
        identifier: brought.identifier,
      },
    };
  }
  const id = parseCommentIdentifier(parentId);
  const placed = placements.get(parentId);
  if (id && carried.S && id.S === carried.S && placed) {
    return {
      ...base,
      parent: { kind: 'comment', C: id.C, name: placed.node.name },
    };
  }
  return null;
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
  // The item's thread and Q-Tube's comments come from their own searches.
  if (carriedThreads.has(root.identifier)) return false;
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
  // The post's author may have hidden comments in their record's body.
  if (parentId === root.identifier) {
    const tree = await withOwnerBody(buildTree(rows, S, owner));
    // Comments whose parent isn't in this thread are placed under it.
    return {
      nodes: tree.comments.filter((node) => node.P === '0'),
      parentService: 'DOCUMENT',
    };
  }
  const id = parseCommentIdentifier(parentId);
  if (id) {
    if (id.S !== S) return { nodes: [], parentService: 'COMMENT' };
    const node = (await withOwnerBody(buildTree(rows, S, owner))).byC.get(id.C);
    const author = authors.get(parentId);
    const same =
      node?.identifier === parentId && (!author || sameName(author, node.name));
    return { nodes: same ? node.replies : [], parentService: 'COMMENT' };
  }
  const author = authors.get(parentId);
  if (!author) return { nodes: [], parentService: 'DOCUMENT' };
  const key = await foreignParentKey('DOCUMENT', author, parentId);
  const tree = await withOwnerBody(
    buildTree(rows, S, { ...owner, foreignParents: new Set([key]) })
  );
  return {
    nodes: tree.foreignAnswers.get(key) || [],
    parentService: 'DOCUMENT',
  };
}

/**
 * The comments that answer this post or reply, as reply list rows, for a
 * post whose conversation is known. One search per conversation, shared;
 * a post that carries an item's conversation adds the item's.
 */
export async function tqc1RepliesUnder(
  parentId: string
): Promise<Tqc1ReplyMeta[]> {
  const root = conversations.get(parentId);
  if (!root) return [];
  const carried = carriedThreads.get(root.identifier);
  // A comment of the item's own is answered in the item's thread only.
  const ofItem =
    broughtItems.has(parentId) ||
    Boolean(
      carried?.S && parseCommentIdentifier(parentId)?.S === carried.S
    );
  const [own, brought] = await Promise.all([
    ofItem ? [] : ownRepliesUnder(parentId, root),
    carried
      ? carriedRepliesUnder(parentId, root, carried).catch(
          () => [] as Tqc1ReplyMeta[]
        )
      : [],
  ]);
  return brought.length ? [...own, ...brought] : own;
}

async function ownRepliesUnder(
  parentId: string,
  root: ConversationPost
): Promise<Tqc1ReplyMeta[]> {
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
    keep(placements, node.identifier, {
      parent,
      parentService,
      node,
      publisher: root.name,
      subject: torqPostSubject(root),
    });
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

function broughtKey(name: string, identifier: string): Promise<string> {
  const id = `${name.toLowerCase()}|${identifier}`;
  let key = broughtKeys.get(id);
  if (!key) {
    key = foreignParentKey('BLOG_COMMENT', name, identifier);
    keep(broughtKeys, id, key);
  }
  return key;
}

interface CarriedView {
  S: string;
  tree: ReturnType<typeof buildTree>;
  older: OlderThread;
  olderById: Map<string, OlderComment>;
  superLikes: QTubeSuperLike[];
  /** Each brought item's key, for answers written in tqc1. */
  keyOf: Map<string, string>;
}

const NO_OLDER: OlderThread = { comments: [], toSuperLikes: new Map() };

/** Q-Tube matches an answer to a SuperLike by its last 6 characters. */
const superLikeTail = (identifier: string) => identifier.slice(-6);

function flattenOlder(thread: OlderThread): OlderComment[] {
  const out: OlderComment[] = [];
  const walk = (list: OlderComment[]) => {
    for (const comment of list) {
      out.push(comment);
      walk(comment.replies);
    }
  };
  walk(thread.comments);
  walk([...thread.toSuperLikes.values()].flat());
  return out;
}

const qtubeParts = () =>
  Promise.all([import('./olderComments'), import('./qtubeStats')]);

/** The item's thread with, for a Q-Tube video, its own comments and SuperLikes. */
async function carriedView(carried: CarriedThread): Promise<CarriedView> {
  if (!carried.S) carried.S = await threadKey(carried.subject);
  const S = carried.S;
  const video = carried.qtube;
  const parts = video ? await qtubeParts() : null;
  const [rows, older, superLikes] = await Promise.all([
    fetchThreadRows(S),
    video && parts
      ? parts[0]
          .loadOlderComments({
            app: 'Q-Tube',
            metadataIdentifier: video.metadataIdentifier,
            channel: video.channel,
          })
          .catch(() => NO_OLDER)
      : NO_OLDER,
    video && parts
      ? parts[1]
          .loadQTubeSuperLikers(video.channel, video.metadataIdentifier)
          .then((likes) => likes.filter((like) => like.identifier))
          .catch(() => [] as QTubeSuperLike[])
      : ([] as QTubeSuperLike[]),
  ]);
  const olderItems = flattenOlder(older);
  const items = [...olderItems, ...superLikes];
  const keys = await Promise.all(
    items.map((item) => broughtKey(item.name, item.identifier))
  );
  const keyOf = new Map(items.map((item, i) => [item.identifier, keys[i]]));
  const tree = await withOwnerBody(
    buildTree(rows, S, {
      owner: carried.publisher,
      foreignParents: new Set(keys),
    })
  );
  return {
    S,
    tree,
    older,
    olderById: new Map(olderItems.map((item) => [item.identifier, item])),
    superLikes,
    keyOf,
  };
}

const metaOf = (item: {
  name: string;
  identifier: string;
  created: number;
  updated?: number | null;
}): Tqc1ReplyMeta => ({
  name: item.name,
  identifier: item.identifier,
  created: item.created,
  ...(item.updated ? { updated: item.updated } : {}),
});

/** A SuperLike's message, '' for none or one that can't be read. */
const superLikeMessage = async (like: QTubeSuperLike) => {
  if (like.message !== undefined) return like.message;
  const [, stats] = await qtubeParts();
  return stats
    .loadQTubeSuperLikeMessage(like.name, like.identifier)
    .catch(() => '');
};

/**
 * The replies the carried item's conversation puts under this post or
 * reply: its comments, and for a Q-Tube video its older comments and the
 * SuperLikes with a message or an answer, each followed by its answers.
 */
async function carriedRepliesUnder(
  parentId: string,
  root: ConversationPost,
  carried: CarriedThread
): Promise<Tqc1ReplyMeta[]> {
  const isRoot = parentId === root.identifier;
  const id = parseCommentIdentifier(parentId);
  const brought = broughtItems.get(parentId);
  if (!isRoot && !brought && !id) return [];
  if (!carried.S) carried.S = await threadKey(carried.subject);
  // A comment in the post's own thread: nothing of the item's is under it.
  if (id && id.S !== carried.S) return [];
  const view = await carriedView(carried);
  const node = id ? view.tree.byC.get(id.C) : undefined;
  if (id && node?.identifier !== parentId) return [];
  const parent: ConversationPost | null = isRoot
    ? null
    : { name: node?.name ?? brought?.name ?? '', identifier: parentId };
  const listed: Tqc1ReplyMeta[] = [];

  const placeComment = (comment: Tqc1Node, service: ParentService) => {
    if (comment.deleted || comment.hiddenByOwner) return;
    keep(placements, comment.identifier, {
      parent,
      parentService: service,
      node: comment,
      publisher: carried.publisher ?? subjectPublisher(carried.subject),
      subject: carried.subject,
    });
    keep(conversations, comment.identifier, root);
    keep(authors, comment.identifier, comment.name);
    listed.push(metaOf(comment));
  };
  const broughtThread = {
    subject: carried.subject,
    publisher: carried.qtube?.channel ?? carried.publisher,
  };
  const placeOlder = (comment: OlderComment) => {
    keep(broughtItems, comment.identifier, {
      kind: 'older',
      name: comment.name,
      identifier: comment.identifier,
      created: comment.created,
      updated: comment.updated,
      parent,
      parentService: 'BLOG_COMMENT',
      ...broughtThread,
    });
    keep(conversations, comment.identifier, root);
    keep(authors, comment.identifier, comment.name);
    listed.push(metaOf(comment));
  };

  if (isRoot) {
    for (const comment of view.tree.comments) placeComment(comment, 'DOCUMENT');
    for (const comment of view.older.comments) placeOlder(comment);
    const shownTails = new Set<string>();
    const messages = await Promise.all(view.superLikes.map(superLikeMessage));
    view.superLikes.forEach((like, index) => {
      const tail = superLikeTail(like.identifier);
      const key = view.keyOf.get(like.identifier);
      const answered =
        (view.older.toSuperLikes.get(tail)?.length ?? 0) > 0 ||
        Boolean(key && view.tree.foreignAnswers.get(key)?.length);
      const message = messages[index].trim();
      // As in Torq, a SuperLike with nothing said and no answer shows with
      // the post's SuperLikes only.
      if (!message && !answered) return;
      shownTails.add(tail);
      const created = like.created ?? 0;
      keep(broughtItems, like.identifier, {
        kind: 'superlike',
        name: like.name,
        identifier: like.identifier,
        created,
        updated: null,
        parent: null,
        parentService: 'BLOG_COMMENT',
        amount: like.amount,
        message,
        recipient: carried.qtube?.channel,
        ...broughtThread,
      });
      keep(conversations, like.identifier, root);
      keep(authors, like.identifier, like.name);
      listed.push(metaOf({ ...like, created }));
    });
    // Answers to a SuperLike that isn't shown stay in the conversation.
    for (const [tail, answers] of view.older.toSuperLikes) {
      if (!shownTails.has(tail)) answers.forEach(placeOlder);
    }
    return listed;
  }

  if (node) {
    for (const answer of node.replies) placeComment(answer, 'COMMENT');
    return listed;
  }

  if (!brought) return listed;
  const olderAnswers =
    brought.kind === 'older'
      ? (view.olderById.get(parentId)?.replies ?? [])
      : (view.older.toSuperLikes.get(superLikeTail(parentId)) ?? []);
  olderAnswers.forEach(placeOlder);
  const key = view.keyOf.get(parentId);
  for (const answer of (key && view.tree.foreignAnswers.get(key)) || []) {
    placeComment(answer, 'BLOG_COMMENT');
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
  const tree = await withOwnerBody(buildTree(rows, id.S, { owner: root.name }));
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
    publisher: root.name,
    subject: torqPostSubject(root),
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

/** Where a comment opened on its own goes: under what it answers. */
interface Above {
  parent: ConversationPost;
  parentService: ParentService;
}

/**
 * A comment in another app's thread, such as on your video, opened from an
 * alert: shown under what it answers, up to the first comment, with what it
 * is about at the top. One that answers nobody shows on its own.
 */
async function onItsOwn(
  id: Tqc1Id,
  identifier: string,
  rows: Tqc1Row[],
  subject: string
): Promise<Placement | null> {
  const tree = buildTree(rows, id.S);
  const node = tree.byC.get(id.C);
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
  const itemLink = item?.link ?? subjectLink(subject);
  const above = await aboveOnItsOwn(node, tree, item?.video, itemLink);
  const publisher = subjectPublisher(subject);
  const placement: Placement = above
    ? { ...above, node, publisher, subject }
    : {
        parent: null,
        parentService: 'DOCUMENT',
        node,
        publisher,
        subject,
        itemLink,
        ...(item?.video ? { itemVideo: item.video } : {}),
      };
  if (qtube) placement.about = qtube.about;
  if (item?.video) placement.subjectName = item.video.name;
  keep(placements, identifier, placement);
  return placement;
}

/**
 * A comment or SuperLike at the top of a post's carried conversation is
 * listed under the post without a parent of its own: any post that carries
 * its item lists it. Read on its own, as when an alert opens an answer to
 * it, it names the post Torq last saw list it, so the chain goes on up.
 */
function listingPost(identifier: string): ConversationPost | null {
  const post = conversations.get(identifier);
  if (!post || post.identifier === identifier) return null;
  return carriedThreads.has(post.identifier) ? post : null;
}

/**
 * What a comment on its own answers: an earlier comment in its thread, or,
 * on a Q-Tube video, one of Q-Tube's own comments or SuperLikes. Null when
 * it answers the item, or what it answers can't be found.
 */
async function aboveOnItsOwn(
  node: Tqc1Node,
  tree: ReturnType<typeof buildTree>,
  video: { name: string; identifier: string } | undefined,
  itemLink: string | undefined
): Promise<Above | null> {
  if (node.P === '0') return null;
  const parent = tree.byC.get(node.P);
  // buildTree puts a comment under its parent only when the parent came first.
  if (parent?.replies.includes(node)) {
    if (parent.deleted) return null;
    return {
      parent: { name: parent.name, identifier: parent.identifier },
      parentService: 'COMMENT',
    };
  }
  if (!video) return null;
  const brought = await broughtOnItsOwn(node.P, video, itemLink).catch(
    () => null
  );
  return brought ? { parent: brought, parentService: 'BLOG_COMMENT' } : null;
}

/**
 * The Q-Tube comment or SuperLike on this video whose key is `key`, kept as
 * a brought reply with the ones above it, so it opens as a reply would. The
 * first of them shows the video.
 */
async function broughtOnItsOwn(
  key: string,
  video: { name: string; identifier: string },
  itemLink: string | undefined
): Promise<ConversationPost | null> {
  const [older, stats] = await qtubeParts();
  const [thread, superLikes] = await Promise.all([
    older
      .loadOlderComments({
        app: 'Q-Tube',
        metadataIdentifier: video.identifier,
        channel: video.name,
      })
      .catch(() => NO_OLDER),
    stats
      .loadQTubeSuperLikers(video.name, video.identifier)
      .then((likes) => likes.filter((like) => like.identifier))
      .catch(() => [] as QTubeSuperLike[]),
  ]);

  // Each item and what it answers, as Q-Tube nests them.
  const above = new Map<string, OlderComment | QTubeSuperLike | null>();
  const olderById = new Map<string, OlderComment>();
  const walk = (
    list: OlderComment[],
    parent: OlderComment | QTubeSuperLike | null
  ) => {
    for (const comment of list) {
      olderById.set(comment.identifier, comment);
      above.set(comment.identifier, parent);
      walk(comment.replies, comment);
    }
  };
  walk(thread.comments, null);
  for (const [tail, answers] of thread.toSuperLikes) {
    const like = superLikes.find(
      (entry) => superLikeTail(entry.identifier) === tail
    );
    walk(answers, like ?? null);
  }
  const likeById = new Map(superLikes.map((like) => [like.identifier, like]));
  const videoThread = {
    subject: tqc1Subjects.qdn('DOCUMENT', video.name, video.identifier),
    publisher: video.name,
  };

  const items = [...olderById.values(), ...superLikes];
  const keys = await Promise.all(
    items.map((entry) => broughtKey(entry.name, entry.identifier))
  );
  const found = items[keys.indexOf(key)];
  if (!found) return null;

  // Up from the one answered to the first, each under the one above it.
  const chain: Array<OlderComment | QTubeSuperLike> = [];
  const seen = new Set<string>();
  for (
    let at: OlderComment | QTubeSuperLike | null | undefined = found;
    at && !seen.has(at.identifier);
    at = above.get(at.identifier)
  ) {
    seen.add(at.identifier);
    chain.push(at);
  }
  for (let index = 0; index < chain.length; index += 1) {
    const entry = chain[index];
    const up = chain[index + 1];
    // One a post's listing placed already stays where that put it.
    if (broughtItems.has(entry.identifier)) continue;
    const first = !up;
    const like = likeById.get(entry.identifier);
    const parent = up ? { name: up.name, identifier: up.identifier } : null;
    const shown = first ? { itemLink, itemVideo: video } : {};
    if (like) {
      keep(broughtItems, like.identifier, {
        kind: 'superlike',
        name: like.name,
        identifier: like.identifier,
        created: like.created ?? 0,
        updated: null,
        parent,
        parentService: 'BLOG_COMMENT',
        amount: like.amount,
        message: (await superLikeMessage(like)).trim(),
        recipient: video.name,
        ...videoThread,
        ...shown,
      });
    } else {
      const comment = entry as OlderComment;
      keep(broughtItems, comment.identifier, {
        kind: 'older',
        name: comment.name,
        identifier: comment.identifier,
        created: comment.created,
        updated: comment.updated,
        parent,
        parentService: 'BLOG_COMMENT',
        ...videoThread,
        ...shown,
      });
    }
  }
  return { name: found.name, identifier: found.identifier };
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
  const { node, itemLink, itemVideo } = place;
  const listedBy = place.parent ? null : listingPost(node.identifier);
  const parent = place.parent ?? listedBy;
  const parentService = listedBy ? 'DOCUMENT' : place.parentService;
  let text = String(body?.text ?? node.text ?? '').trim();
  // Only the start of a long text is in the description.
  if (!body && node.needsBody && !node.hasMedia && text) text = `${text}…`;
  const links = [
    ...mediaLinks(body?.media, node.name),
    ...(itemLink ? [itemLink] : []),
  ];
  const plainLinks = inlineAppLinksIn(text);
  const app = otherAppOf(node);
  const appLink = app
    ? writtenInLink(app, place.subject, place.subjectName ?? place.publisher)
    : null;
  // A tip the comment carries, for the post to check on chain (useCommentTip).
  const bodyTip = readBodyTip(body);
  const tip =
    bodyTip && node.tip && place.publisher && tipsAgree(node.tip, bodyTip)
      ? { ...bodyTip, publisher: place.publisher }
      : null;
  return {
    text: [text, ...links].filter(Boolean).join('\n\n'),
    timestamp: node.created,
    name: node.name,
    // Q-Apps, websites and widgets the words name show in the sentence, not
    // as cards: a comment keeps no list of links meant as text.
    ...(plainLinks.length ? { plainLinks } : {}),
    // Written in another app: Torq says which, and opens it there.
    ...(app ? { app } : {}),
    ...(appLink ? { appLink } : {}),
    ...(tip ? { tip } : {}),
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
 * A Q-Tube comment or SuperLike as a Torq reply, once a post that carries
 * its video has listed it. Nothing for one opened any other way.
 */
export async function fetchBroughtReplyPublish(ref: {
  name: string;
  identifier: string;
}): Promise<FetchedPublish> {
  const item = broughtItems.get(ref.identifier);
  if (!item || !sameName(item.name, ref.name)) return NOT_FOUND;
  const listedBy = item.parent ? null : listingPost(item.identifier);
  let text = item.message ?? '';
  if (item.kind === 'older') {
    const { fetchOlderTexts } = await import('./olderComments');
    const texts = await fetchOlderTexts([
      {
        app: 'Q-Tube',
        service: 'BLOG_COMMENT',
        name: item.name,
        identifier: item.identifier,
        created: item.created,
        updated: item.updated,
        replies: [],
      },
    ]).catch(() => new Map<string, string>());
    const found = texts.get(`${item.name}|${item.identifier}`);
    // Nothing to show yet: the thread waits for it and asks again.
    if (!found) return { hasResource: true, resource: null, error: null };
    text = found;
  }
  const plainLinks = inlineAppLinksIn(text);
  return {
    hasResource: true,
    resource: {
      qortalMetadata: {
        name: item.name,
        identifier: item.identifier,
        service: 'BLOG_COMMENT',
        created: item.created,
        ...(item.updated ? { updated: item.updated } : {}),
      } as unknown as QortalMetadata,
      data: {
        text: [text, item.itemLink].filter(Boolean).join('\n\n'),
        timestamp: item.created,
        name: item.name,
        // As in replyPost: Q-Apps the words name stay in the sentence.
        ...(plainLinks.length ? { plainLinks } : {}),
        app: 'Q-Tube',
        appLink: writtenInLink('Q-Tube', item.subject, item.publisher),
        ...(item.itemVideo
          ? {
              videos: [
                {
                  name: item.itemVideo.name,
                  identifier: item.itemVideo.identifier,
                  service: 'DOCUMENT',
                  display: 'card' as const,
                },
              ],
            }
          : {}),
        ...(item.kind === 'superlike'
          ? {
              qtubeSuperLike: {
                amount: item.amount ?? 0,
                to: item.recipient ?? '',
              },
            }
          : {}),
        ...(item.parent
          ? {
              location: {
                name: item.parent.name,
                identifier: item.parent.identifier,
                service: item.parentService,
              },
            }
          : listedBy
            ? {
                location: {
                  name: listedBy.name,
                  identifier: listedBy.identifier,
                  service: 'DOCUMENT',
                },
              }
            : {}),
      },
    },
    error: null,
  };
}

/**
 * A reply edited here shows its new words the next time it is read, before
 * search lists the change.
 */
export function rememberEditedReply(identifier: string, text: string) {
  const brought = broughtItems.get(identifier);
  if (brought) {
    if (brought.kind === 'superlike') brought.message = text;
    brought.updated = Date.now();
  }
  const placed = placements.get(identifier);
  if (placed) {
    placed.node = {
      ...placed.node,
      text,
      needsBody: false,
      updated: Date.now(),
    };
  }
}

/** A comment deleted here is gone the next time it is read. */
export function rememberDeletedReply(identifier: string) {
  const placed = placements.get(identifier);
  if (placed) placed.node = { ...placed.node, deleted: true };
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
  carriedThreads.clear();
  broughtItems.clear();
  broughtKeys.clear();
}
