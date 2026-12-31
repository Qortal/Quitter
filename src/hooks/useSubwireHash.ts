import { useMemo } from 'react';
import { EnumCollisionStrength, useGlobal } from 'qapp-core';
import { SUBWIRE_PUBLIC_SALT } from '../utils/subwireLikes';
import type { HashFn } from '../utils/superLikes';

/**
 * SubWire's hash (its salt, high strength): what its tip records'
 * identifiers are made of. Null until qapp-core is ready.
 */
export function useSubwireHash(): HashFn | null {
  const { identifierOperations } = useGlobal();
  const hashString = identifierOperations?.hashString;
  return useMemo<HashFn | null>(
    () =>
      hashString
        ? (value: string) =>
            hashString(value, EnumCollisionStrength.HIGH, SUBWIRE_PUBLIC_SALT)
        : null,
    [hashString]
  );
}
