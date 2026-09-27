/**
 * A phone reply is in progress. The floating back button shares the Post
 * button's corner, so callers keep it hidden from the first keystroke until
 * the keyboard has closed.
 */
let writingCount = 0;
const listeners = new Set<() => void>();

function emit(): void {
  listeners.forEach((listener) => listener());
}

export function replyComposerWriting(): boolean {
  return writingCount > 0;
}

export function pushReplyComposer(): void {
  writingCount += 1;
  emit();
}

export function popReplyComposer(): void {
  writingCount = Math.max(0, writingCount - 1);
  emit();
}

export function subscribeReplyComposer(listener: () => void): () => void {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

export function resetReplyComposerFocus(): void {
  writingCount = 0;
  emit();
}

/**
 * Hide the floating back control while a reply is being written, and keep it
 * hidden after the field blurs until the keyboard is gone. That covers the
 * tap on Post, which blurs the field before the click lands.
 */
export function backButtonHiddenDuringReply(
  phone: boolean,
  writing: boolean,
  keyboardOpen: boolean,
  currentlyHidden: boolean
): boolean {
  if (!phone) return false;
  if (writing) return true;
  return currentlyHidden && keyboardOpen;
}
