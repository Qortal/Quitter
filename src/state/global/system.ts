import { atom } from 'jotai';
import { readHubFrameTheme } from '../../utils/hubBoot';

export enum EnumTheme {
  LIGHT = 1,
  DARK = 2,
}

export function themeFromHubFrame(theme = readHubFrameTheme()): EnumTheme {
  return theme === 'light' ? EnumTheme.LIGHT : EnumTheme.DARK;
}

// Match Hub's current iframe theme on the first paint so refresh does not flash dark.
export const themeAtom = atom<EnumTheme>(themeFromHubFrame());

// Atom to hold whether the app is using a public node
export const isPublicNodeAtom = atom<boolean>(false);
