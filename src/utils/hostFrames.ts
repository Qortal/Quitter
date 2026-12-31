/**
 * Whether a message came from a window above Torq's: GO or Hub, or the
 * frame they nest Torq in. Hosts post from their top window, and Torq's
 * direct parent is the host's own frame, so `source === window.parent`
 * would turn every real message away. Torq itself, frames inside it and a
 * missing source never count. (The same walk as in useQortalFullScreen.)
 */
export function fromAncestorFrame(source: MessageEventSource | null): boolean {
  let frame: Window | null = window;
  while (source && frame && frame !== window.top) {
    frame = frame.parent;
    if (frame === source) return true;
  }
  return false;
}
