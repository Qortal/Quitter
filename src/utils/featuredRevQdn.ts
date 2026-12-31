import { EnumCollisionStrength, objectToBase64 } from 'qapp-core';
import { FriendlyError } from './friendlyError';
import type { QappIdentifierOperations } from './qappTypes';

/**
 * The Rev someone features on their profile, next to their calendar: one
 * small DOCUMENT under their name, like a pinned post's. Publishing it again
 * replaces it; `revIdentifier: null` features none.
 */
export const FEATURED_REV_ENTITY = 'rev_featured';

export interface FeaturedRevDocument {
  version: 1;
  /** One of the person's own Revs, or null for none. */
  revIdentifier: string | null;
}

type HashOperations = Pick<QappIdentifierOperations, 'hashString'>;

export async function featuredRevIdentifier(
  operations: HashOperations
): Promise<string> {
  const hash = await operations.hashString(
    FEATURED_REV_ENTITY,
    EnumCollisionStrength.HIGH
  );
  if (!hash) throw new Error('Could not make the featured Rev identifier');
  return hash;
}

/** The Rev named in a fetched document, if any. */
export function readFeaturedRev(response: unknown): string | null {
  if (!response || typeof response !== 'object') return null;
  const record = response as Record<string, unknown>;
  const data =
    'revIdentifier' in record
      ? record
      : record.data && typeof record.data === 'object'
        ? (record.data as Record<string, unknown>)
        : null;
  const identifier = data?.revIdentifier;
  return typeof identifier === 'string' && identifier ? identifier : null;
}

/**
 * The identifier of the Rev `name` features, or null when they feature
 * none, or it can't be told.
 */
export async function fetchFeaturedRev(
  name: string,
  operations: HashOperations
): Promise<string | null> {
  if (!name) return null;
  try {
    const identifier = await featuredRevIdentifier(operations);
    const response = await qortalRequest({
      action: 'FETCH_QDN_RESOURCE',
      name,
      service: 'DOCUMENT',
      identifier,
    });
    return readFeaturedRev(response);
  } catch {
    return null;
  }
}

/** Features one of your own Revs on your profile, or none with null. */
export async function publishFeaturedRev(
  name: string,
  revIdentifier: string | null,
  operations: HashOperations
): Promise<void> {
  if (!name) {
    throw new FriendlyError('Sign in with a Qortal name to feature a Rev.');
  }
  const identifier = await featuredRevIdentifier(operations);
  const document: FeaturedRevDocument = { version: 1, revIdentifier };
  await qortalRequest({
    action: 'PUBLISH_QDN_RESOURCE',
    service: 'DOCUMENT',
    name,
    identifier,
    data64: await objectToBase64(document),
  });
}
