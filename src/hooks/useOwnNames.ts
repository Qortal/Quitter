import { useMemo } from 'react';
import { useAtomValue } from 'jotai';
import { useGlobal } from 'qapp-core';
import { userNamesAtom } from '../state/global/userNames';

/** The name in use and every other name the account owns. */
export function useOwnNames(): string[] {
  const { auth } = useGlobal();
  const names = useAtomValue(userNamesAtom);
  const active = auth?.name;
  return useMemo(
    () => [
      ...new Set(
        [active, ...names].filter((name): name is string => Boolean(name))
      ),
    ],
    [active, names]
  );
}
