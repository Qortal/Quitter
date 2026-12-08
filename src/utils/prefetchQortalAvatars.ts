import { qortalAvatarUrl } from './mentionSearch';
import {
  avatarStorePending,
  storeAvatarFrom,
  whenStoredAvatarsRead,
} from './avatarStore';
import { keepAvatarPicture, loadedAvatarSrc } from './loadedAvatar';
import {
  confirmAvatarMissing,
  findPublishedAvatars,
  isAvatarMissing,
} from './missingAvatars';

const MAX_CONCURRENT = 3;
const queued: string[] = [];
const seen = new Set<string>();
let inflight = 0;

function pump() {
  if (typeof Image === 'undefined') return;

  while (inflight < MAX_CONCURRENT && queued.length > 0) {
    const name = queued.shift();
    if (!name) break;
    inflight += 1;
    const image = new Image();
    const done = () => {
      inflight = Math.max(0, inflight - 1);
      pump();
    };
    image.onload = () => {
      // Kept small on this device, or else held, so the cards that show it
      // later don't download it again.
      if (!storeAvatarFrom(name, image)) keepAvatarPicture(image.src, image);
      done();
    };
    image.onerror = () => {
      // Remembered if it was never published, so it isn't asked for again.
      void confirmAvatarMissing(name);
      done();
    };
    image.src = qortalAvatarUrl(name);
  }
}

/**
 * Warms the cache with these names' avatars, a few at a time, skipping names
 * known to have none. With askFirst, one search first says which of them
 * have one, so names without cost no request (and no 404 in the console):
 * for lists where many have none, such as someone's own names. Without it
 * loading starts at once, for lists where nearly all have one.
 */
export function prefetchQortalAvatars(
  names: string[],
  { askFirst = false }: { askFirst?: boolean } = {}
) {
  // Names this device already has a copy of are left out, once it's read.
  if (avatarStorePending()) {
    void whenStoredAvatarsRead().then(() =>
      prefetchQortalAvatars(names, { askFirst })
    );
    return;
  }
  const fresh = [
    ...new Set(
      names.filter(
        (name) =>
          name &&
          name !== 'User' &&
          !seen.has(name) &&
          !loadedAvatarSrc(name) &&
          !isAvatarMissing(name)
      )
    ),
  ];
  if (!fresh.length) return;
  fresh.forEach((name) => seen.add(name));
  const load = (toLoad: string[]) => {
    queued.push(...toLoad);
    pump();
  };
  if (!askFirst) {
    load(fresh);
    return;
  }
  void findPublishedAvatars(fresh)
    .then(
      (published) => fresh.filter((name) => published.has(name.trim())),
      // The node couldn't say: try them all.
      () => fresh
    )
    .then(load);
}

export function resetQortalAvatarPrefetch() {
  queued.length = 0;
  seen.clear();
  inflight = 0;
}
