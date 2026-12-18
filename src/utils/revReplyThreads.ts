import type { RevReply } from './revReplies';

/** One reply as listed: where it sits, and whom it answers. */
export interface RevReplyLine<T extends RevReply> {
  reply: T;
  /** 0 answers the Rev; 1 sits under the reply its conversation began with. */
  depth: 0 | 1;
  /** The name of the person it answers, when it answers a reply. */
  to?: string;
}

// Far more than any real conversation; stops a loop of replyTo links.
const MAX_HOPS = 50;

/**
 * A Rev's replies as a conversation: the first at the top, so what came
 * first reads first. Answers to a reply sit under the reply their
 * conversation began with, oldest first, each saying whom it answers. One
 * whose reply is gone (deleted, or not loaded) stays at the top level and
 * still says whom it answered.
 */
export function threadRevReplies<T extends RevReply>(
  replies: readonly T[]
): RevReplyLine<T>[] {
  // Same-time replies keep the order they came in.
  const ordered = replies
    .map((reply, index) => ({ reply, index }))
    .sort((a, b) => a.reply.createdAt - b.reply.createdAt || a.index - b.index)
    .map((entry) => entry.reply);
  const byId = new Map(ordered.map((reply) => [reply.identifier, reply]));

  const rootOf = (reply: T): T => {
    let current = reply;
    const seen = new Set<string>([current.identifier]);
    for (let hop = 0; hop < MAX_HOPS; hop++) {
      const parent = current.replyTo && byId.get(current.replyTo.identifier);
      if (!parent) return current;
      // Answers that answer each other: each stays at the top, so none of
      // them is lost.
      if (seen.has(parent.identifier)) return reply;
      seen.add(parent.identifier);
      current = parent;
    }
    return reply;
  };

  const roots: T[] = [];
  const answers = new Map<string, T[]>();
  for (const reply of ordered) {
    const root = rootOf(reply);
    if (root === reply) {
      roots.push(reply);
      continue;
    }
    const list = answers.get(root.identifier);
    if (list) list.push(reply);
    else answers.set(root.identifier, [reply]);
  }

  return roots.flatMap((root) => [
    { reply: root, depth: 0 as const, to: root.replyTo?.name },
    ...(answers.get(root.identifier) ?? []).map((reply) => ({
      reply,
      depth: 1 as const,
      to: reply.replyTo?.name,
    })),
  ]);
}

/** When a reply was written, in full, for a pointer resting on its age. */
export function replyDateTitle(createdAt: number): string | undefined {
  return createdAt > 0 ? new Date(createdAt).toLocaleString() : undefined;
}
