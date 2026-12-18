/**
 * Replies to a Rev. Each is a small DOCUMENT under the replier's name with
 * identifier buildIdentifier(REV_REPLY, revIdentifier), so one search lists
 * a Rev's replies. Its description carries `~rply<hash>~` for the Rev's
 * poster and the Rev's identifier, so the poster can be told about it.
 * A reply to another reply names it in `replyTo` (added later: older
 * replies, and older Torq, leave it out and answer the Rev). Later still,
 * the description tells the others a reply concerns: `~rto<hash>~` for the
 * person answered and `~@hash~` for each person @mentioned, while they fit.
 */
import { EnumCollisionStrength, objectToBase64 } from 'qapp-core';
import { ENTITY_REV_REPLY } from '../constants/qdn';
import {
  cachedHashString,
  cachedSearchPrefix,
  invalidateQdnSearchesForIdentifier,
  searchQdnResources,
} from './qdnResourceSearch';
import { cleanRevText, isRevIdentifier, isRevMentionName } from './revLayers';
import type { RevIdentifierOperations } from './revQdn';
import { FriendlyError } from './friendlyError';
import { mentionedNames } from './mentionMarkers';
import { QDN_DESCRIPTION_MAX_BYTES } from './hashtagSearch';

declare const qortalRequest: (
  params: Record<string, unknown>
) => Promise<unknown>;

export const REV_REPLY_MAX_CHARS = 300;
export const REV_REPLY_TITLE = 'Rev reply';
const REV_REPLY_VERSION = 1;

type Lists = Parameters<typeof searchQdnResources>[0];

/** The reply another one answers: who wrote it, and its identifier. */
export interface RevReplyTarget {
  name: string;
  identifier: string;
}

export interface RevReply {
  name: string;
  identifier: string;
  revName: string;
  revIdentifier: string;
  text: string;
  createdAt: number;
  /** The reply this one answers; missing when it answers the Rev. */
  replyTo?: RevReplyTarget;
}

/** A `replyTo` as published, or undefined when it isn't one. */
export function normalizeRevReplyTarget(
  value: unknown
): RevReplyTarget | undefined {
  if (!value || typeof value !== 'object') return undefined;
  const { name, identifier } = value as Record<string, unknown>;
  if (!isRevMentionName(name) || !isRevIdentifier(identifier)) return undefined;
  return { name, identifier };
}

/** Search prefix for one Rev's replies. */
export async function revReplyPrefix(
  identifierOperations: Pick<RevIdentifierOperations, 'buildSearchPrefix'>,
  revIdentifier: string
): Promise<string> {
  const prefix = await cachedSearchPrefix(
    identifierOperations,
    ENTITY_REV_REPLY,
    revIdentifier
  );
  if (!prefix) throw new Error('Failed to build the Rev reply prefix');
  return prefix;
}

/** Search prefix for replies to any Rev, for notifications. */
export async function revReplyNotificationPrefix(
  identifierOperations: Pick<RevIdentifierOperations, 'buildSearchPrefix'>
): Promise<string> {
  const prefix = await cachedSearchPrefix(
    identifierOperations,
    ENTITY_REV_REPLY,
    ''
  );
  if (!prefix) throw new Error('Failed to build the Rev reply prefix');
  return prefix;
}

/** The marker a Rev's poster searches for to find replies to their Revs. */
export function revReplyMarker(posterHash: string): string {
  return `~rply${posterHash}~`;
}

/** The marker the person a reply answers searches for. */
export function revReplyAnswerMarker(hash: string): string {
  return `~rto${hash}~`;
}

/** The marker each person a reply @mentions searches for, as in posts. */
export function revReplyMentionMarker(hash: string): string {
  return `~@${hash}~`;
}

const sameName = (a: string, b: string) =>
  a.trim().toLowerCase() === b.trim().toLowerCase();

/**
 * Who else a reply concerns, each told once: the person it answers, then
 * the people it mentions. Its writer and the Rev's poster are left out (the
 * poster's `~rply~` mark tells them already).
 */
export function revReplyTold(
  reply: Pick<RevReply, 'name' | 'revName' | 'text' | 'replyTo'>
): { answered?: string; mentioned: string[] } {
  const skip = [reply.name, reply.revName];
  const answered =
    reply.replyTo && !skip.some((name) => sameName(name, reply.replyTo!.name))
      ? reply.replyTo.name
      : undefined;
  if (answered) skip.push(answered);
  const mentioned: string[] = [];
  for (const name of mentionedNames(reply.text)) {
    if (!isRevMentionName(name)) continue;
    if (skip.some((other) => sameName(other, name))) continue;
    skip.push(name);
    mentioned.push(name);
  }
  return { answered, mentioned };
}

/** The Rev a reply belongs to, read back from its description. */
export function revIdentifierFromDescription(description: unknown): string {
  if (typeof description !== 'string') return '';
  const match = description.match(/~rv([^~]+)~/);
  return match && isRevIdentifier(match[1]) ? match[1] : '';
}

export function cleanRevReplyText(value: unknown): string {
  return Array.from(cleanRevText(value))
    .slice(0, REV_REPLY_MAX_CHARS)
    .join('')
    .trim();
}

export function normalizeRevReply(
  value: unknown,
  identifier: string,
  expectedName?: string
): RevReply | null {
  if (!value || typeof value !== 'object') return null;
  const source = value as Record<string, unknown>;
  if (source.version !== REV_REPLY_VERSION) return null;
  const { name, revName, revIdentifier } = source;
  if (!isRevMentionName(name) || (expectedName && name !== expectedName)) {
    return null;
  }
  if (!isRevMentionName(revName) || !isRevIdentifier(revIdentifier)) {
    return null;
  }
  const text = cleanRevReplyText(source.text);
  if (!text) return null;
  const createdAt =
    typeof source.createdAt === 'number' && Number.isFinite(source.createdAt)
      ? source.createdAt
      : 0;
  const replyTo = normalizeRevReplyTarget(source.replyTo);
  // A reply can't answer itself.
  return replyTo && replyTo.identifier !== identifier
    ? { name, identifier, revName, revIdentifier, text, createdAt, replyTo }
    : { name, identifier, revName, revIdentifier, text, createdAt };
}

function decode(response: unknown): unknown {
  if (!response) return null;
  if (typeof response === 'object') return response;
  if (typeof response !== 'string') return null;
  try {
    return JSON.parse(response);
  } catch {
    // Base64 next.
  }
  try {
    const bytes = Uint8Array.from(atob(response), (char) => char.charCodeAt(0));
    return JSON.parse(new TextDecoder().decode(bytes));
  } catch {
    return null;
  }
}

export async function fetchRevReply(
  name: string,
  identifier: string
): Promise<RevReply | null> {
  try {
    const response = await qortalRequest({
      action: 'FETCH_QDN_RESOURCE',
      name,
      service: 'DOCUMENT',
      identifier,
    });
    return normalizeRevReply(decode(response), identifier, name);
  } catch {
    return null;
  }
}

/** A Rev's replies, oldest first, like a conversation. */
export async function fetchRevReplies(
  lists: Lists,
  identifierOperations: Pick<RevIdentifierOperations, 'buildSearchPrefix'>,
  rev: { name: string; identifier: string },
  options: { fresh?: boolean; limit?: number } = {}
): Promise<RevReply[]> {
  const prefix = await revReplyPrefix(identifierOperations, rev.identifier);
  const rows = await searchQdnResources(
    lists,
    {
      service: 'DOCUMENT',
      identifier: prefix,
      prefix: true,
      reverse: true,
      mode: 'ALL',
      limit: options.limit ?? 60,
    },
    { fresh: options.fresh }
  );
  const found: RevReply[] = [];
  // A few at a time: each reply is its own small document.
  const queue = rows
    .map((row) => row as { name?: unknown; identifier?: unknown })
    .filter(
      (row): row is { name: string; identifier: string } =>
        typeof row.name === 'string' &&
        typeof row.identifier === 'string' &&
        row.identifier.startsWith(prefix)
    );
  for (let index = 0; index < queue.length; index += 4) {
    const batch = await Promise.all(
      queue
        .slice(index, index + 4)
        .map((row) => fetchRevReply(row.name, row.identifier))
    );
    for (const reply of batch) {
      if (
        reply &&
        reply.revIdentifier === rev.identifier &&
        reply.revName === rev.name
      ) {
        found.push(reply);
      }
    }
  }
  return found.sort((a, b) => a.createdAt - b.createdAt);
}

export interface PublishRevReplyParams {
  userName: string;
  identifierOperations: RevIdentifierOperations & {
    buildIdentifier: (
      entityType: string,
      parentId: string | null
    ) => Promise<string | null | undefined>;
  };
  rev: { name: string; identifier: string };
  text: string;
  /** The reply this one answers, if any. */
  replyTo?: RevReplyTarget;
  now?: number;
}

/** One reply as a QDN resource, ready to publish alone or with others. */
export async function buildRevReplyResource({
  userName,
  identifierOperations,
  rev,
  text,
  replyTo,
  now = Date.now(),
}: PublishRevReplyParams): Promise<{
  reply: RevReply;
  resource: {
    name: string;
    service: 'DOCUMENT';
    identifier: string;
    data64: string;
    title: string;
    description: string;
  };
}> {
  if (!userName) throw new Error('A Qortal name is required to reply');
  const clean = cleanRevReplyText(text);
  if (!clean) throw new FriendlyError('Write a reply first.');
  const identifier = await identifierOperations.buildIdentifier(
    ENTITY_REV_REPLY,
    rev.identifier
  );
  if (!identifier) throw new Error('Failed to create a reply identifier');

  const reply: RevReply = {
    name: userName,
    identifier,
    revName: rev.name,
    revIdentifier: rev.identifier,
    text: clean,
    createdAt: now,
  };
  const target = normalizeRevReplyTarget(replyTo);
  if (target) reply.replyTo = target;
  const posterHash = await cachedHashString(
    identifierOperations as Parameters<typeof cachedHashString>[0],
    rev.name,
    EnumCollisionStrength.HIGH
  );
  let description = [
    posterHash ? revReplyMarker(posterHash) : '',
    `~rv${rev.identifier}~`,
  ]
    .filter(Boolean)
    .join(',');
  // Then whoever else it concerns, while they fit in Qortal's 240 bytes.
  const { answered, mentioned } = revReplyTold(reply);
  const encoder = new TextEncoder();
  const people: Array<[string, (hash: string) => string]> = mentioned.map(
    (name) => [name, revReplyMentionMarker]
  );
  if (answered) people.unshift([answered, revReplyAnswerMarker]);
  for (const [name, marker] of people) {
    const hash = await cachedHashString(
      identifierOperations as Parameters<typeof cachedHashString>[0],
      name,
      EnumCollisionStrength.HIGH
    );
    if (!hash) continue;
    const next = `${description},${marker(hash)}`;
    if (encoder.encode(next).length > QDN_DESCRIPTION_MAX_BYTES) break;
    description = next;
  }
  return {
    reply,
    resource: {
      name: userName,
      service: 'DOCUMENT',
      identifier,
      data64: await objectToBase64({
        version: REV_REPLY_VERSION,
        name: reply.name,
        revName: reply.revName,
        revIdentifier: reply.revIdentifier,
        text: reply.text,
        createdAt: reply.createdAt,
        ...(reply.replyTo && { replyTo: reply.replyTo }),
      }),
      title: REV_REPLY_TITLE,
      description,
    },
  };
}

/** After publishing, a Rev's reply search runs fresh. */
export async function forgetRevReplySearch(
  identifierOperations: Pick<RevIdentifierOperations, 'buildSearchPrefix'>,
  revIdentifier: string
) {
  try {
    invalidateQdnSearchesForIdentifier(
      await revReplyPrefix(identifierOperations, revIdentifier)
    );
  } catch {
    // The next search after the cache expires finds it.
  }
}

export async function publishRevReply(
  params: PublishRevReplyParams
): Promise<RevReply> {
  const { reply, resource } = await buildRevReplyResource(params);
  await qortalRequest({ action: 'PUBLISH_QDN_RESOURCE', ...resource });
  await forgetRevReplySearch(
    params.identifierOperations,
    params.rev.identifier
  );
  return reply;
}
