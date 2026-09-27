import {
  attachmentKind,
  fetchQdnBlob,
  guessMimeFromFilename,
  humanizeAttachmentFilename,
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

export async function saveQdnFile(attachment: PostAttachment): Promise<void> {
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

  const fetched = await fetchQdnBlob(
    attachment.name,
    attachment.service,
    attachment.identifier,
    attachment
  );
  const mime =
    attachment.mimeType || fetched.type || guessMimeFromFilename(filename);
  const blob =
    mime && fetched.type !== mime ? new Blob([fetched], { type: mime }) : fetched;

  if (typeof qortalRequest === 'function') {
    try {
      await qortalRequest({
        action: 'SAVE_FILE',
        filename,
        blob,
        mimeType: blob.type || mime || 'application/octet-stream',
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
