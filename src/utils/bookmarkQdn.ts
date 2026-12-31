import { EnumCollisionStrength } from 'qapp-core';
import {
  normalizeBookmarkStore,
  type BookmarkStore,
} from './bookmarkHelpers';
import type { QappIdentifierOperations } from './qappTypes';

export const BOOKMARK_ENTITY = 'bookmark';

declare const qortalRequest: (params: {
  action: string;
  service?: string;
  name?: string;
  identifier?: string;
  data64?: string;
  title?: string;
  filename?: string;
}) => Promise<unknown>;

type IdentifierOperations = Pick<QappIdentifierOperations, 'hashString'>;

export async function buildBookmarkIdentifier(
  identifierOperations: IdentifierOperations
): Promise<string> {
  const strength =
    typeof EnumCollisionStrength.HIGH === 'number'
      ? EnumCollisionStrength.HIGH
      : 14;
  const bookmarkHash = await identifierOperations.hashString(
    BOOKMARK_ENTITY,
    strength
  );

  if (!bookmarkHash) {
    throw new Error('Failed to create bookmark identifier');
  }

  return bookmarkHash;
}

function decodeFetchedJson(response: unknown): Record<string, unknown> | null {
  if (!response) return null;
  if (typeof response === 'object') {
    return response as Record<string, unknown>;
  }
  if (typeof response !== 'string') return null;

  try {
    const parsed = JSON.parse(response);
    if (parsed && typeof parsed === 'object') {
      return parsed as Record<string, unknown>;
    }
  } catch {
    // Try base64 next.
  }

  try {
    const parsed = JSON.parse(decodeURIComponent(escape(atob(response))));
    if (parsed && typeof parsed === 'object') {
      return parsed as Record<string, unknown>;
    }
  } catch {
    return null;
  }

  return null;
}

function readBookmarkPayload(response: unknown): BookmarkStore | null {
  const record = decodeFetchedJson(response);
  if (!record) return null;

  return (
    normalizeBookmarkStore(record) ||
    normalizeBookmarkStore(record.data) ||
    null
  );
}

/**
 * The bookmarks saved to this name. Null when what's there isn't bookmarks;
 * a failed fetch throws, so it isn't taken for "nothing saved".
 */
export async function fetchBookmarksFromQdn(
  userName: string,
  identifierOperations: IdentifierOperations
): Promise<BookmarkStore | null> {
  if (!userName) return null;

  const identifier = await buildBookmarkIdentifier(identifierOperations);
  const response = await qortalRequest({
    action: 'FETCH_QDN_RESOURCE',
    name: userName,
    service: 'DOCUMENT',
    identifier,
  });

  return readBookmarkPayload(response);
}
