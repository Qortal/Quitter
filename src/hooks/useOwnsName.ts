import { useEffect, useState } from 'react';
import { fetchOwnNames } from '../utils/ownNames';

/**
 * Whether the account at `address` owns `name`. False until the node
 * answers, and when it can't.
 */
export function useOwnsName(address: string | null | undefined, name: string) {
  const [owns, setOwns] = useState(false);

  useEffect(() => {
    setOwns(false);
    if (!address) return;
    let live = true;
    fetchOwnNames(address)
      .then((names) => {
        if (live) setOwns(names.includes(name));
      })
      .catch(() => {});
    return () => {
      live = false;
    };
  }, [address, name]);

  return owns;
}
