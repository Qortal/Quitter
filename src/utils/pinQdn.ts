import {
  EnumCollisionStrength,
  objectToBase64,
  QortalMetadata,
} from 'qapp-core';

export const PIN_ENTITY = 'pin';

export interface PinnedPostRef {
  postIdentifier: string;
  postName: string;
}

export async function buildPinIdentifier(identifierOperations: {
  hashString: (value: string, strength: string) => Promise<string | null>;
}): Promise<string> {
  const pinHash = await identifierOperations.hashString(
    PIN_ENTITY,
    EnumCollisionStrength.HIGH
  );

  if (!pinHash) {
    throw new Error('Failed to create pin identifier');
  }

  return pinHash;
}

function readPinPayload(response: unknown): PinnedPostRef | null {
  if (!response || typeof response !== 'object') return null;

  const record = response as Record<string, unknown>;
  const data =
    typeof record.postIdentifier === 'string'
      ? record
      : record.data && typeof record.data === 'object'
        ? (record.data as Record<string, unknown>)
        : null;

  if (
    !data ||
    typeof data.postIdentifier !== 'string' ||
    typeof data.postName !== 'string' ||
    !data.postIdentifier ||
    !data.postName
  ) {
    return null;
  }

  return {
    postIdentifier: data.postIdentifier,
    postName: data.postName,
  };
}

export async function fetchPinnedPost(
  userName: string,
  identifierOperations: {
    hashString: (value: string, strength: string) => Promise<string | null>;
  }
): Promise<PinnedPostRef | null> {
  if (!userName) return null;

  const identifier = await buildPinIdentifier(identifierOperations);

  try {
    const response = await qortalRequest({
      action: 'FETCH_QDN_RESOURCE',
      name: userName,
      service: 'DOCUMENT',
      identifier,
    });

    return readPinPayload(response);
  } catch {
    return null;
  }
}

export async function pinPost(
  postIdentifier: string,
  postName: string,
  currentUserName: string,
  identifierOperations: {
    hashString: (value: string, strength: string) => Promise<string | null>;
  }
): Promise<string> {
  if (!currentUserName) {
    throw new Error('A Qortal name is required to pin a post');
  }
  if (!postIdentifier || !postName) {
    throw new Error('Post identifier and name are required');
  }
  if (postName !== currentUserName) {
    throw new Error('You can only pin your own posts');
  }

  const identifier = await buildPinIdentifier(identifierOperations);
  const pinBase64 = await objectToBase64({
    postIdentifier,
    postName,
  });

  await qortalRequest({
    action: 'PUBLISH_QDN_RESOURCE',
    service: 'DOCUMENT',
    name: currentUserName,
    identifier,
    data64: pinBase64,
  });

  return identifier;
}

export async function unpinPost(
  currentUserName: string,
  identifierOperations: {
    hashString: (value: string, strength: string) => Promise<string | null>;
  },
  deleteResourceFn: (resourcesToDelete: QortalMetadata[]) => Promise<boolean>
): Promise<void> {
  if (!currentUserName) {
    throw new Error('A Qortal name is required to unpin a post');
  }

  const identifier = await buildPinIdentifier(identifierOperations);

  await deleteResourceFn([
    {
      name: currentUserName,
      service: 'DOCUMENT',
      identifier,
    } as QortalMetadata,
  ]);
}
