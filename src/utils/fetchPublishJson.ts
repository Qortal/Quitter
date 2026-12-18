import type { QortalMetadata } from 'qapp-core';
import {
  fetchBroughtReplyPublish,
  fetchTqc1ReplyPublish,
  isBroughtReply,
  isTqc1Reply,
} from './tqc1Replies';
import { subwireArticleAsPost } from './subwireLinks';

/**
 * A QDN JSON document, such as a post, with its search metadata: what
 * qapp-core's `fetchPublish` returns, but downloaded as plain JSON.
 * qapp-core asks the node for `?encoding=base64` and decodes that on the
 * main thread one character at a time: a third more to download, and a
 * long pause for a big photo post.
 */

export interface FetchedPublish {
  hasResource: boolean | null;
  resource: {
    qortalMetadata: QortalMetadata;
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    data: any;
  } | null;
  error: string | null;
}

export interface PublishRef {
  name: string;
  service: string;
  identifier: string;
}

// As qapp-core: 12 downloads at a time, 3 tries 10 s apart.
const AT_ONCE = 12;
const TRIES = 3;
const RETRY_MS = 10_000;

let running = 0;
const waiting: Array<() => void> = [];

function takeTurn(): Promise<void> {
  if (running < AT_ONCE) {
    running += 1;
    return Promise.resolve();
  }
  return new Promise((resolve) => waiting.push(resolve));
}

function endTurn() {
  const next = waiting.shift();
  // The turn passes straight to the next download in line.
  if (next) next();
  else running -= 1;
}

const wait = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

async function downloadJson(path: string): Promise<unknown> {
  for (let attempt = 1; ; attempt += 1) {
    try {
      await takeTurn();
      let text: string;
      try {
        const response = await fetch(path);
        if (!response.ok) throw new Error('Error in downloading');
        text = await response.text();
      } finally {
        endTurn();
      }
      return JSON.parse(text);
    } catch (error) {
      if (attempt >= TRIES) throw error;
      await wait(RETRY_MS);
    }
  }
}

export async function fetchPublishJson(
  ref: PublishRef
): Promise<FetchedPublish> {
  // A Torq Standard comment, read as a reply wherever Torq lists it.
  if (isTqc1Reply(ref.identifier)) return fetchTqc1ReplyPublish(ref);
  // A Q-Tube comment or SuperLike, under a post that carries its video.
  if (isBroughtReply(ref.identifier)) return fetchBroughtReplyPublish(ref);
  const name = encodeURIComponent(ref.name);
  const identifier = encodeURIComponent(ref.identifier);
  let hasResource: boolean | null = null;
  try {
    const search = await fetch(
      `/arbitrary/resources/search?mode=ALL&service=${ref.service}&limit=1&includemetadata=true&reverse=true&excludeblocked=true&name=${name}&exactmatchnames=true&offset=0&identifier=${identifier}`,
      { method: 'GET', headers: { 'Content-Type': 'application/json' } }
    );
    if (!search.ok) {
      return { hasResource, resource: null, error: 'Invalid search params' };
    }
    const found: unknown = await search.json();
    const metadata = Array.isArray(found)
      ? (found[0] as QortalMetadata | undefined)
      : undefined;
    // Nothing found, or a 32-byte placeholder left by a delete.
    if (!metadata || metadata.size === 32) {
      return { hasResource: false, resource: null, error: null };
    }
    hasResource = true;
    const data = await downloadJson(
      `/arbitrary/${ref.service}/${name}/${identifier}`
    );
    return {
      hasResource,
      resource: {
        qortalMetadata: metadata,
        data: subwireArticleAsPost(ref, data),
      },
      error: null,
    };
  } catch {
    // As qapp-core: a body that never came reads as found but empty.
    return { hasResource, resource: null, error: null };
  }
}

/** Tests: forget the downloads in flight. */
export function resetFetchPublishJson() {
  running = 0;
  waiting.length = 0;
}
