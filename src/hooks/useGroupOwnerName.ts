import { useEffect, useState } from 'react';
import { fetchGroupInfo } from '../utils/groupMetadata';

/** The name a group's avatar is published under, once looked up. */
export function useGroupOwnerName(groupId?: number): string | undefined {
  const [owner, setOwner] = useState<{ groupId: number; name: string }>();

  useEffect(() => {
    if (!groupId) return;
    let cancelled = false;
    fetchGroupInfo(groupId)
      .then((info) => {
        if (!cancelled && info?.ownerName) {
          setOwner({ groupId, name: info.ownerName });
        }
      })
      .catch(() => {});
    return () => {
      cancelled = true;
    };
  }, [groupId]);

  return owner && owner.groupId === groupId ? owner.name : undefined;
}
