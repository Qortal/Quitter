/**
 * Hub asks before a publish in a prompt of its own, outside Torq's frame,
 * and leaves the keyboard there once it is answered: keys pressed after
 * that (a Rev's arrow keys, Space) go to Hub, not Torq, until the page is
 * clicked. This takes the keyboard back once Hub has answered. With an app
 * budget there is no prompt, Torq keeps the keyboard, and nothing moves.
 *
 * Only call it while what asked is still on screen: a Hub tab in the
 * background is hidden without the page being told, and must not take the
 * keyboard from the tab in front.
 */
export function takeBackKeyboard(): void {
  if (typeof document === 'undefined' || typeof window === 'undefined') {
    return;
  }
  if (document.hasFocus() || document.visibilityState === 'hidden') return;
  try {
    window.focus();
  } catch {
    // Not allowed here: a click on the page still brings the keys back.
  }
}
