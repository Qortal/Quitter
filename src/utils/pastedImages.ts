import { dataUrlToImageFile } from './qdnAttachments';

const IMAGE_NAME_RE = /\.(png|jpe?g|webp|gif|bmp|avif|heic|heif)$/i;

export function isImageFile(file: { name?: string; type?: string }): boolean {
  const type = String(file.type || '').toLowerCase();
  if (type.startsWith('image/')) return true;
  return !type && IMAGE_NAME_RE.test(String(file.name || ''));
}

/** Phones often hand over a nameless, sometimes typeless, clipboard image. */
function namedImageFile(file: File, itemType: string, index: number): File {
  const type = file.type || itemType || 'image/png';
  const ext = (type.split('/')[1] || 'png').replace('jpeg', 'jpg');
  const name =
    file.name && file.name !== 'image' && IMAGE_NAME_RE.test(file.name)
      ? file.name
      : `pasted-image-${Date.now()}-${index + 1}.${ext}`;
  if (file.type === type && file.name === name) return file;
  return new File([file], name, { type, lastModified: file.lastModified });
}

/**
 * Image files in a paste or drop. Desktop browsers fill `items`; Android
 * WebViews and keyboards sometimes only fill `files`, or type the item but
 * not the file.
 */
export function clipboardImageFiles(
  data: DataTransfer | null | undefined
): File[] {
  if (!data) return [];
  const fromFiles = Array.from(data.files || []).filter(isImageFile);
  if (fromFiles.length) {
    return fromFiles.map((file, index) => namedImageFile(file, '', index));
  }
  const found: File[] = [];
  Array.from(data.items || []).forEach((item) => {
    if (item.kind === 'string' || typeof item.getAsFile !== 'function') return;
    const itemType = String(item.type || '').toLowerCase();
    const file = item.getAsFile();
    if (!file) return;
    if (!itemType.startsWith('image/') && !isImageFile(file)) return;
    found.push(namedImageFile(file, itemType, found.length));
  });
  return found;
}

/** `<img>` sources in pasted HTML (a picture copied from a page or app). */
export function clipboardImageSources(
  data: DataTransfer | null | undefined
): string[] {
  const html = data?.getData?.('text/html') || '';
  if (!html || !/<img\b/i.test(html)) return [];
  const doc = new DOMParser().parseFromString(html, 'text/html');
  return imageSourcesIn(doc.body);
}

export function imageSourcesIn(root: ParentNode | null | undefined): string[] {
  if (!root) return [];
  return Array.from(root.querySelectorAll('img'))
    .map((img) => img.getAttribute('src') || '')
    .filter((src) => /^(data:image\/|blob:|https?:)/i.test(src));
}

/** Loads a pasted or keyboard-inserted picture as a file. Null if it can't. */
export async function imageFileFromSource(
  src: string,
  index = 0
): Promise<File | null> {
  if (src.startsWith('data:')) {
    const file = dataUrlToImageFile(src);
    return file && isImageFile(file) ? namedImageFile(file, '', index) : null;
  }
  try {
    const response = await fetch(src);
    if (!response.ok) return null;
    const blob = await response.blob();
    if (!String(blob.type).startsWith('image/')) return null;
    return namedImageFile(new File([blob], ''), blob.type, index);
  } catch {
    return null;
  }
}

/** Clipboard files with no type and no telling name: maybe a picture. */
export function untypedClipboardFiles(
  data: DataTransfer | null | undefined
): File[] {
  if (!data) return [];
  const untyped = (file: File | null): file is File =>
    Boolean(file) && !file!.type && !isImageFile(file!);
  const fromFiles = Array.from(data.files || []).filter(untyped);
  if (fromFiles.length) return fromFiles;
  return Array.from(data.items || [])
    .filter(
      (item) =>
        item.kind !== 'string' &&
        typeof item.getAsFile === 'function' &&
        !item.type
    )
    .map((item) => item.getAsFile())
    .filter(untyped);
}

function startsWith(bytes: Uint8Array, offset: number, text: string) {
  return [...text].every((char, i) => bytes[offset + i] === char.charCodeAt(0));
}

/** The picture type from a file's first bytes, or '' when it is not one. */
export async function sniffImageType(file: Blob): Promise<string> {
  const bytes = new Uint8Array(await file.slice(0, 16).arrayBuffer());
  if (bytes[0] === 0x89 && startsWith(bytes, 1, 'PNG')) return 'image/png';
  if (bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff) {
    return 'image/jpeg';
  }
  if (startsWith(bytes, 0, 'GIF8')) return 'image/gif';
  if (startsWith(bytes, 0, 'RIFF') && startsWith(bytes, 8, 'WEBP')) {
    return 'image/webp';
  }
  if (startsWith(bytes, 0, 'BM')) return 'image/bmp';
  if (startsWith(bytes, 4, 'ftyp')) {
    if (startsWith(bytes, 8, 'avif')) return 'image/avif';
    if (
      ['heic', 'heix', 'mif1', 'msf1'].some((brand) =>
        startsWith(bytes, 8, brand)
      )
    ) {
      return 'image/heic';
    }
  }
  return '';
}

export async function sniffedImageFiles(files: File[]): Promise<File[]> {
  const typed = await Promise.all(
    files.map(async (file, index) => {
      const type = await sniffImageType(file).catch(() => '');
      return type ? namedImageFile(file, type, index) : null;
    })
  );
  return typed.filter((file): file is File => Boolean(file));
}
