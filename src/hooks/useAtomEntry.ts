import { useMemo } from 'react';
import { useAtomValue, type Atom } from 'jotai';
import { selectAtom } from 'jotai/utils';

/**
 * One post's entry in a map kept for every post, such as the likes waiting
 * on Hub. The card re-renders only when its own entry changes: reading the
 * whole map re-rendered every card in the feed for one tap on one heart.
 */
export function useAtomEntry<V>(
  mapAtom: Atom<Record<string, V>>,
  key: string | null | undefined,
  equal?: (a: V | undefined, b: V | undefined) => boolean
): V | undefined {
  const entryAtom = useMemo(
    () =>
      selectAtom(
        mapAtom,
        (map): V | undefined => (key ? map[key] : undefined),
        equal
      ),
    [mapAtom, key, equal]
  );
  return useAtomValue(entryAtom);
}

const NO_ENTRIES = Object.freeze({}) as Record<string, never>;

const has = (map: object, key: string) =>
  Object.prototype.hasOwnProperty.call(map, key);

function sameEntries<V>(a: Record<string, V>, b: Record<string, V>) {
  if (a === b) return true;
  const keys = Object.keys(a);
  if (keys.length !== Object.keys(b).length) return false;
  return keys.every((key) => has(b, key) && a[key] === b[key]);
}

/**
 * Several entries of such a map, as a smaller map holding only those keys,
 * for code that looks entries up by key itself.
 */
export function useAtomEntries<V>(
  mapAtom: Atom<Record<string, V>>,
  keys: readonly (string | null | undefined)[]
): Record<string, V> {
  const wanted = keys.filter((key): key is string => !!key);
  const joined = JSON.stringify(wanted);
  const entriesAtom = useMemo(() => {
    const list: string[] = JSON.parse(joined);
    return selectAtom(
      mapAtom,
      (map) => {
        let picked: Record<string, V> | null = null;
        for (const key of list) {
          if (!has(map, key)) continue;
          picked ??= {};
          picked[key] = map[key];
        }
        return picked ?? (NO_ENTRIES as Record<string, V>);
      },
      sameEntries
    );
  }, [mapAtom, joined]);
  return useAtomValue(entriesAtom);
}
