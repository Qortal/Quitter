import {
  attachmentKind,
  fetchQdnBlob,
  guessMimeFromFilename,
  humanizeAttachmentFilename,
  rememberedQdnBlob,
  type PostAttachment,
} from './qdnAttachments';
import { imageAuthorToken } from './saveImage';

declare const qortalRequest: (params: Record<string, unknown>) => Promise<unknown>;

function sanitizeDownloadName(value: string) {
  return value.replace(/[\\/:*?"<>|]+/g, ' ').replace(/\s+/g, ' ').trim() || 'file';
}

export function filenameForAttachment(attachment: PostAttachment): string {
  const base = sanitizeDownloadName(
    humanizeAttachmentFilename(attachment.filename || attachment.identifier)
  );
  if (attachmentKind(attachment) !== 'image') return base;
  const who = imageAuthorToken(attachment.name);
  if (!who || base.toLowerCase().includes(who.toLowerCase())) return base;
  const ext = base.match(/(\.[a-z0-9]{1,8})$/i)?.[1] || '';
  const stem = ext ? base.slice(0, -ext.length) : base;
  return sanitizeDownloadName(`${stem}-${who}${ext}`);
}

function downloadBlob(blob: Blob, filename: string) {
  const objectUrl = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = objectUrl;
  link.download = filename;
  link.rel = 'noopener';
  document.body.appendChild(link);
  link.click();
  link.remove();
  window.setTimeout(() => URL.revokeObjectURL(objectUrl), 1000);
}

function declineMessage(error: unknown) {
  if (error instanceof Error) return error.message;
  if (typeof error === 'string') return error;
  if (error && typeof error === 'object' && 'error' in error) {
    const inner = (error as { error?: unknown }).error;
    if (typeof inner === 'string') return inner;
  }
  return '';
}

// One save per resource at a time: a double tap must not send SAVE_FILE twice.
const savesInFlight = new Map<string, Promise<void>>();

export function saveQdnFile(attachment: PostAttachment): Promise<void> {
  const key = `${attachment.service}/${attachment.name}/${attachment.identifier}`;
  const running = savesInFlight.get(key);
  if (running) return running;
  const save = saveOnce(attachment).finally(() => savesInFlight.delete(key));
  savesInFlight.set(key, save);
  return save;
}

async function saveOnce(attachment: PostAttachment): Promise<void> {
  const filename = filenameForAttachment(attachment);
  const location = {
    service: attachment.service,
    name: attachment.name,
    identifier: attachment.identifier,
  };
  const encryption =
    attachment.key && attachment.iv
      ? {
          encryptionType: 'streamed-v1',
          key: attachment.key,
          iv: attachment.iv,
          mimeType: attachment.mimeType || 'application/octet-stream',
        }
      : undefined;

  // Reuse what playback already downloaded, and pass it on untouched: Qortal
  // GO pairs SAVE_FILE with the download whose size equals blob.size.
  const blob =
    rememberedQdnBlob(
      attachment.name,
      attachment.service,
      attachment.identifier
    ) ||
    (await fetchQdnBlob(
      attachment.name,
      attachment.service,
      attachment.identifier,
      attachment
    ));
  const mime =
    attachment.mimeType || blob.type || guessMimeFromFilename(filename);

  if (typeof qortalRequest === 'function') {
    try {
      await qortalRequest({
        action: 'SAVE_FILE',
        filename,
        blob,
        mimeType: mime || 'application/octet-stream',
        location,
        ...(encryption ? { encryption } : {}),
      });
      return;
    } catch (error) {
      const message = declineMessage(error);
      if (/declin|abort/i.test(message)) {
        throw error instanceof Error ? error : new Error(message);
      }
    }
  }

  downloadBlob(blob, filename);
}
