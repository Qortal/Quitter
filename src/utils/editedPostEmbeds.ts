import {
  findLibraryGifEmbeds,
  libraryGifKey,
  type PostLibraryGif,
} from './libraryGifs';
import {
  attachmentKey,
  findAttachmentRefsInText,
  type PostAttachment,
} from './qdnAttachments';
import { findSubscreenLinks } from './subscreenLinks';
import { findQTubeLinks, removeUrlFromText } from './qtubeLinks';

type NamedRef = { name?: string; identifier?: string };

function videoIdentity(name: string, identifier: string): string {
  return `${name.trim().toLowerCase()}::${identifier.trim().replace(/_metadata$/, '')}`;
}

function videoKeys(videos: NamedRef[] | undefined): Set<string> {
  const keys = new Set<string>();
  for (const video of videos || []) {
    const name = video.name?.trim();
    const identifier = video.identifier?.trim();
    if (!name || !identifier) continue;
    keys.add(videoIdentity(name, identifier));
  }
  return keys;
}

function attachmentKeys(
  attachments:
    | Array<{ name: string; service: string; identifier: string }>
    | undefined
): Set<string> {
  return new Set((attachments || []).map((item) => attachmentKey(item)));
}

function gifKeys(gifs: PostLibraryGif[] | undefined): Set<string> {
  return new Set(
    (gifs || [])
      .filter((gif) => gif?.name && gif?.identifier)
      .map((gif) => libraryGifKey(gif))
  );
}

/**
 * Drop embed links for pictures, files, GIFs, and videos that were on the
 * post and are not part of the edit. Links for media that is still attached
 * stay, and so do links the author added in this edit.
 */
export function stripRemovedPostEmbeds(
  text: string,
  options: {
    originalAttachments?: PostAttachment[];
    keptAttachments?: PostAttachment[];
    originalGifs?: PostLibraryGif[];
    keptGifs?: PostLibraryGif[];
    originalVideos?: NamedRef[];
    keptVideos?: NamedRef[];
  }
): string {
  const removedAttachments = attachmentKeys(options.originalAttachments);
  for (const key of attachmentKeys(options.keptAttachments)) {
    removedAttachments.delete(key);
  }
  const removedGifs = gifKeys(options.originalGifs);
  for (const key of gifKeys(options.keptGifs)) {
    removedGifs.delete(key);
  }
  const removedVideos = videoKeys(options.originalVideos);
  for (const key of videoKeys(options.keptVideos)) {
    removedVideos.delete(key);
  }

  let next = text || '';
  if (
    removedAttachments.size === 0 &&
    removedGifs.size === 0 &&
    removedVideos.size === 0
  ) {
    return next;
  }

  for (const ref of findAttachmentRefsInText(next)) {
    if (!ref.name || !ref.service || !ref.identifier) continue;
    const key = attachmentKey({
      name: ref.name,
      service: ref.service,
      identifier: ref.identifier,
    });
    if (!removedAttachments.has(key)) continue;
    next = removeUrlFromText(next, ref.url);
  }

  for (const embed of findLibraryGifEmbeds(next)) {
    if (!removedGifs.has(libraryGifKey(embed.gif))) continue;
    next = removeUrlFromText(next, embed.url);
  }

  for (const link of [...findQTubeLinks(next), ...findSubscreenLinks(next)]) {
    if (!removedVideos.has(videoIdentity(link.ref.name, link.ref.identifier))) {
      continue;
    }
    next = removeUrlFromText(next, link.url);
  }

  return next;
}
