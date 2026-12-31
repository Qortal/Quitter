import type { EnumCollisionStrength } from 'qapp-core';
import type { HashString, QappLists } from './qappTypes';

declare const qortalRequest: (params: {
  action: string;
  name?: string;
  service?: string;
  identifier?: string;
  data64?: string;
}) => Promise<unknown>;

/** Subwire's published salt. Likes must use it or they will not match Subwire. */
export const SUBWIRE_PUBLIC_SALT = '0drEPfUciLNhQZF9NFBg6RLnwcff/g3Ic7mm3VrIJKw=';

export const SUBWIRE_LIKE_DATA = 'this article has been liked';

/** hash('like') + hash(articleIdentifier), both with Subwire's salt. */
export async function subwireLikeIdentifier(
  hashString: HashString,
  articleIdentifier: string,
  strength: EnumCollisionStrength
): Promise<string | null> {
  const likeHash = await hashString('like', strength, SUBWIRE_PUBLIC_SALT);
  const articleHash = await hashString(
    articleIdentifier,
    strength,
    SUBWIRE_PUBLIC_SALT
  );
  if (!likeHash || !articleHash) return null;
  return `${likeHash}${articleHash}`;
}

export async function publishSubwireLike(
  articleIdentifier: string,
  userName: string,
  hashString: HashString,
  strength: EnumCollisionStrength
): Promise<string> {
  const identifier = await subwireLikeIdentifier(
    hashString,
    articleIdentifier,
    strength
  );
  if (!identifier) throw new Error('Failed to create like identifier');
  await qortalRequest({
    action: 'PUBLISH_QDN_RESOURCE',
    service: 'DOCUMENT',
    name: userName,
    identifier,
    data64: btoa(SUBWIRE_LIKE_DATA),
  });
  return identifier;
}

export async function removeSubwireLike(
  articleIdentifier: string,
  userName: string,
  hashString: HashString,
  strength: EnumCollisionStrength,
  deleteResource: QappLists['deleteResource']
): Promise<void> {
  const identifier = await subwireLikeIdentifier(
    hashString,
    articleIdentifier,
    strength
  );
  if (!identifier) throw new Error('Failed to create like identifier');
  await deleteResource([
    { name: userName, service: 'DOCUMENT', identifier },
  ]);
}
