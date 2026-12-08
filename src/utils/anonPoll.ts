import { FriendlyError } from './friendlyError';

export const ANON_VOTE_TITLE = 'anon-vote';

function isVoteOptionId(value: string) {
  return /^opt_[A-Za-z0-9]+$/.test(value);
}

const KEY_BYTES = 32;
const IV_BYTES = 12;

function bytesToBase64(bytes: Uint8Array): string {
  let binary = '';
  for (let index = 0; index < bytes.length; index += 1) {
    binary += String.fromCharCode(bytes[index]);
  }
  return btoa(binary);
}

function base64ToBytes(value: string): Uint8Array {
  const binary = atob(value);
  const bytes = new Uint8Array(binary.length);
  for (let index = 0; index < binary.length; index += 1) {
    bytes[index] = binary.charCodeAt(index);
  }
  return bytes;
}

export function isAnonVoteKey(value: unknown): value is string {
  if (typeof value !== 'string' || !value.trim()) return false;
  try {
    return base64ToBytes(value.trim()).length === KEY_BYTES;
  } catch {
    return false;
  }
}

export function createAnonVoteKey(): string {
  return bytesToBase64(crypto.getRandomValues(new Uint8Array(KEY_BYTES)));
}

async function importVoteKey(voteKey: string): Promise<CryptoKey> {
  const raw = base64ToBytes(voteKey.trim());
  if (raw.length !== KEY_BYTES) {
    throw new Error('Anon poll key is invalid');
  }
  return crypto.subtle.importKey('raw', raw, 'AES-GCM', false, [
    'encrypt',
    'decrypt',
  ]);
}

// Qortal ENCRYPT_DATA opens only for listed public keys, so a public tally
// cannot use it. The choice is sealed with the poll key and kept out of the
// resource title. Readers tally the boxes; the app does not show who voted.
export async function encryptAnonVote(
  optionId: string,
  voteKey: string
): Promise<string> {
  if (!crypto.subtle) {
    throw new FriendlyError(
      'Anonymous votes need Qortal running on this device.'
    );
  }
  if (!isVoteOptionId(optionId)) {
    throw new Error('A poll option is required');
  }
  const key = await importVoteKey(voteKey);
  const iv = crypto.getRandomValues(new Uint8Array(IV_BYTES));
  const plaintext = new TextEncoder().encode(JSON.stringify({ optionId }));
  const cipher = new Uint8Array(
    await crypto.subtle.encrypt({ name: 'AES-GCM', iv }, key, plaintext)
  );
  const packed = new Uint8Array(iv.length + cipher.length);
  packed.set(iv, 0);
  packed.set(cipher, iv.length);
  return bytesToBase64(packed);
}

export async function decryptAnonVote(
  box: string,
  voteKey: string
): Promise<string | null> {
  try {
    const packed = base64ToBytes(box.trim());
    if (packed.length <= IV_BYTES) return null;
    const key = await importVoteKey(voteKey);
    const iv = packed.slice(0, IV_BYTES);
    const cipher = packed.slice(IV_BYTES);
    const plain = await crypto.subtle.decrypt(
      { name: 'AES-GCM', iv },
      key,
      cipher
    );
    const parsed = JSON.parse(new TextDecoder().decode(plain)) as {
      optionId?: unknown;
    };
    return typeof parsed.optionId === 'string' && isVoteOptionId(parsed.optionId)
      ? parsed.optionId
      : null;
  } catch {
    return null;
  }
}

export function readAnonVoteBox(data: unknown): string | null {
  if (!data || typeof data !== 'object') return null;
  const box = (data as { box?: unknown }).box;
  return typeof box === 'string' && box.trim() ? box.trim() : null;
}
