import { atom } from 'jotai';

export enum EnumTheme {
  LIGHT = 1,
  DARK = 2,
}

// Atom to hold the current theme
export const themeAtom = atom<EnumTheme>(EnumTheme.DARK);

// Atom to hold whether the app is using a public node
export const isPublicNodeAtom = atom<boolean>(false);
