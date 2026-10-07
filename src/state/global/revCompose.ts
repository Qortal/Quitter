import { atom } from 'jotai';

/**
 * Opening the Rev editor from outside Torq: Qortal GO's "Rev" button opens
 * qortal://APP/Torq/rev/new, and its share sheet sends the shared photo or
 * video along in an OPEN_REV_COMPOSER message (useIframeListener).
 */

/** The link that opens the Rev editor over Home. */
export const REV_COMPOSE_PATH = '/rev/new';

/** How long a request waits for a sign-in in progress before it is dropped. */
export const REV_COMPOSE_SIGN_IN_WAIT_MS = 5000;

/** A host asks for the Rev editor: `{ action, requestId, file? }`. */
export const OPEN_REV_COMPOSER_ACTION = 'OPEN_REV_COMPOSER';
/** Torq's answer to the window that asked: `{ action, requestId }`. */
export const OPEN_REV_COMPOSER_RECEIVED_ACTION = 'OPEN_REV_COMPOSER_RECEIVED';

export interface RevComposeRequest {
  id: string;
  /** A photo or video to start from. */
  file: File | null;
}

/**
 * Waiting for SocialApp, which opens the editor once someone with a name is
 * signed in (as the "New Rev" buttons need), or drops it otherwise.
 */
export const revComposeRequestAtom = atom<RevComposeRequest | null>(null);

/**
 * A file for an open editor to add. The editor takes it through its own
 * checks (pickFiles), adds it to the draft as a new Rev while the set has
 * room, and clears it, so a later open doesn't add it again.
 */
export const revEditorSeedAtom = atom<File | null>(null);

/** A photo or video sent with a request, as a File; anything else is null. */
export function toRevComposeFile(value: unknown): File | null {
  if (typeof Blob === 'undefined' || !(value instanceof Blob)) return null;
  // A shared file may come without a type; the editor knows it by its name.
  if (typeof File !== 'undefined' && value instanceof File && !value.type) {
    return value;
  }
  if (!/^(image|video)\//i.test(value.type)) return null;
  if (typeof File !== 'undefined' && value instanceof File) return value;
  const extension = value.type.split('/')[1]?.split(/[;+]/)[0] || 'bin';
  return new File([value], `shared.${extension}`, { type: value.type });
}
