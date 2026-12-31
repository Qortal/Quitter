/**
 * QDN services by the number an ARBITRARY transaction carries, as Core's
 * Service enum numbers them.
 */
const SERVICES: Record<number, string> = {
  1: 'AUTO_UPDATE',
  100: 'ARBITRARY_DATA',
  120: 'QCHAT_ATTACHMENT',
  121: 'QCHAT_ATTACHMENT_PRIVATE',
  130: 'ATTACHMENT',
  131: 'ATTACHMENT_PRIVATE',
  140: 'FILE',
  141: 'FILE_PRIVATE',
  150: 'FILES',
  160: 'CHAIN_DATA',
  200: 'WEBSITE',
  300: 'GIT_REPOSITORY',
  400: 'IMAGE',
  401: 'IMAGE_PRIVATE',
  410: 'THUMBNAIL',
  420: 'QCHAT_IMAGE',
  500: 'VIDEO',
  501: 'VIDEO_PRIVATE',
  600: 'AUDIO',
  601: 'AUDIO_PRIVATE',
  610: 'QCHAT_AUDIO',
  620: 'QCHAT_VOICE',
  630: 'VOICE',
  631: 'VOICE_PRIVATE',
  640: 'PODCAST',
  700: 'BLOG',
  777: 'BLOG_POST',
  778: 'BLOG_COMMENT',
  800: 'DOCUMENT',
  801: 'DOCUMENT_PRIVATE',
  900: 'LIST',
  910: 'PLAYLIST',
  1000: 'APP',
  1100: 'METADATA',
  1110: 'JSON',
  1200: 'GIF_REPOSITORY',
  1300: 'STORE',
  1310: 'PRODUCT',
  1330: 'OFFER',
  1340: 'COUPON',
  1400: 'CODE',
  1410: 'PLUGIN',
  1420: 'EXTENSION',
  1500: 'GAME',
  1510: 'ITEM',
  1600: 'NFT',
  1700: 'DATABASE',
  1710: 'SNAPSHOT',
  1800: 'COMMENT',
  1810: 'CHAIN_COMMENT',
  1900: 'MAIL',
  1901: 'MAIL_PRIVATE',
  1910: 'MESSAGE',
  1911: 'MESSAGE_PRIVATE',
};

/** The service's name, from its number or its name. Empty when unknown. */
export function qdnServiceName(value: unknown): string {
  if (typeof value === 'number') return SERVICES[value] || '';
  const text = String(value ?? '').trim();
  if (/^\d+$/.test(text)) return SERVICES[Number(text)] || '';
  return Object.values(SERVICES).includes(text.toUpperCase())
    ? text.toUpperCase()
    : '';
}

/** Encrypted or chat-only data: a card never says what is in it. */
export function isPrivateQdnService(service: string): boolean {
  return /_PRIVATE$/.test(service) || /^QCHAT_/.test(service);
}

const SERVICE_LABELS: Record<string, string> = {
  APP: 'App',
  WEBSITE: 'Website',
  IMAGE: 'Image',
  THUMBNAIL: 'Thumbnail',
  VIDEO: 'Video',
  AUDIO: 'Audio',
  VOICE: 'Voice note',
  PODCAST: 'Podcast',
  BLOG: 'Blog',
  BLOG_POST: 'Blog post',
  BLOG_COMMENT: 'Blog comment',
  DOCUMENT: 'Document',
  FILE: 'File',
  FILES: 'Files',
  ATTACHMENT: 'Attachment',
  PLAYLIST: 'Playlist',
  LIST: 'List',
  GIF_REPOSITORY: 'GIFs',
  STORE: 'Store',
  PRODUCT: 'Product',
  GAME: 'Game',
  CODE: 'Code',
  GIT_REPOSITORY: 'Code repository',
  JSON: 'Data',
  METADATA: 'Metadata',
  COMMENT: 'Comment',
  MAIL: 'Mail',
  MESSAGE: 'Message',
};

/** "Blog post" for BLOG_POST, and so on. */
export function qdnServiceLabel(service: string): string {
  const known = SERVICE_LABELS[service];
  if (known) return known;
  const words = service.toLowerCase().replace(/_/g, ' ');
  return words.charAt(0).toUpperCase() + words.slice(1);
}
