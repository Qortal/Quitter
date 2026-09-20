declare const qortalRequest: (params: {
  action: string;
  filename?: string;
  file?: File;
}) => Promise<unknown>;

export function filenameForImageDataUrl(dataUrl: string, index: number) {
  const mime = dataUrl.match(/^data:([^;,]+)/i)?.[1] || 'image/jpeg';
  const ext =
    mime === 'image/png' ? 'png' : mime === 'image/webp' ? 'webp' : 'jpg';
  return `torq-photo-${index + 1}.${ext}`;
}

export async function saveImageFromDataUrl(
  dataUrl: string,
  filename: string
): Promise<void> {
  const response = await fetch(dataUrl);
  const blob = await response.blob();
  const file = new File([blob], filename, {
    type: blob.type || 'image/jpeg',
  });

  if (typeof qortalRequest === 'function') {
    try {
      await qortalRequest({
        action: 'SAVE_FILE',
        filename,
        file,
      });
      return;
    } catch {
      // Hub may not support SAVE_FILE. Fall through to a download.
    }
  }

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
