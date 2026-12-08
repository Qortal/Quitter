export const ATTACHMENT_THUMB_MAX_PX = 400;
export const ATTACHMENT_THUMB_QUALITY = 0.72;
export const ATTACHMENT_THUMB_MAX_BYTES = 450_000;

const IMAGE_EXT = ['jpg', 'jpeg', 'png', 'webp', 'gif', 'bmp', 'avif'];

export function isAttachmentThumbnailFile(file?: File | null): file is File {
  if (!file) return false;
  const type = String(file.type || '').toLowerCase();
  if (type.startsWith('image/')) return true;
  const ext = String(file.name || '').split('.').pop()?.toLowerCase() || '';
  return IMAGE_EXT.includes(ext);
}

export function imageMimeFromFile(file: File): string {
  const type = String(file.type || '').toLowerCase();
  if (type.startsWith('image/')) return type;
  const ext = String(file.name || '').split('.').pop()?.toLowerCase() || '';
  if (ext === 'png') return 'image/png';
  if (ext === 'webp') return 'image/webp';
  if (ext === 'gif') return 'image/gif';
  if (ext === 'bmp') return 'image/bmp';
  if (ext === 'avif') return 'image/avif';
  return 'image/jpeg';
}

export function typedImageFile(file: File): File {
  const type = imageMimeFromFile(file);
  if (file.type === type) return file;
  return new File([file], file.name || 'cover.jpg', { type });
}

function resizeImageFile(
  file: File,
  maxPx: number,
  quality: number
): Promise<File | null> {
  return new Promise((resolve) => {
    let settled = false;
    const finish = (value: File | null) => {
      if (settled) return;
      settled = true;
      window.clearTimeout(timer);
      resolve(value);
    };
    const timer = window.setTimeout(() => finish(null), 5000);
    let url = '';
    try {
      url = URL.createObjectURL(file);
    } catch {
      finish(null);
      return;
    }
    const image = new Image();
    image.onload = () => {
      try {
        const sourceWidth = image.naturalWidth || image.width || 1;
        const sourceHeight = image.naturalHeight || image.height || 1;
        const scale = Math.min(1, maxPx / Math.max(sourceWidth, sourceHeight));
        const width = Math.max(1, Math.round(sourceWidth * scale));
        const height = Math.max(1, Math.round(sourceHeight * scale));
        const canvas = document.createElement('canvas');
        canvas.width = width;
        canvas.height = height;
        const context = canvas.getContext('2d');
        if (!context) {
          URL.revokeObjectURL(url);
          finish(null);
          return;
        }
        context.drawImage(image, 0, 0, width, height);
        canvas.toBlob(
          (blob) => {
            URL.revokeObjectURL(url);
            if (!blob) {
              finish(null);
              return;
            }
            finish(new File([blob], 'cover.jpg', { type: 'image/jpeg' }));
          },
          'image/jpeg',
          quality
        );
      } catch {
        URL.revokeObjectURL(url);
        finish(null);
      }
    };
    image.onerror = () => {
      URL.revokeObjectURL(url);
      finish(null);
    };
    image.src = url;
  });
}

function canResizeImages(): boolean {
  if (typeof document === 'undefined' || typeof Image === 'undefined') {
    return false;
  }
  if (typeof navigator !== 'undefined' && /jsdom/i.test(navigator.userAgent)) {
    return false;
  }
  try {
    const canvas = document.createElement('canvas');
    return Boolean(canvas.getContext?.('2d') && canvas.toBlob);
  } catch {
    return false;
  }
}

export async function prepareAttachmentThumbnail(file: File): Promise<File> {
  const typed = typedImageFile(file);
  if (canResizeImages()) {
    try {
      const resized = await resizeImageFile(
        typed,
        ATTACHMENT_THUMB_MAX_PX,
        ATTACHMENT_THUMB_QUALITY
      );
      if (resized && resized.size > 0 && resized.size <= ATTACHMENT_THUMB_MAX_BYTES) {
        return resized;
      }
    } catch {
      /* fall through */
    }
  }
  if (typed.size <= ATTACHMENT_THUMB_MAX_BYTES) {
    return new File([typed], typed.name || 'cover.jpg', { type: typed.type });
  }
  throw new Error('Thumbnail is too large to publish');
}
