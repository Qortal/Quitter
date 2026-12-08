import { atom } from 'jotai';

export interface FeaturedRevEntry {
  /** The Rev featured on the profile, or null for none. */
  identifier: string | null;
  /** Looked up this session, or set by the owner here. */
  fetched: boolean;
}

/** Each profile's featured Rev, by name. */
export const featuredRevsAtom = atom<Record<string, FeaturedRevEntry>>({});
