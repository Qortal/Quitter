/** How a shortcut's modifier reads on this device: ⌘ on Apple, Ctrl+ elsewhere. */
export const shortcutMod =
  typeof navigator !== 'undefined' && /Mac|iPhone|iPad/.test(navigator.platform)
    ? '⌘'
    : 'Ctrl+';
