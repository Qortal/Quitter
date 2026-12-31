/**
 * The small card a link sticker shows: what kind of link it is, a title,
 * and a picture when there is one. Built on the loaders Torq's post cards
 * already use, and cached, so a Rev seen twice does not fetch twice.
 */
import { parseGroupJoinLink } from './qortalGroupLinks';
import { fetchGroupInfo } from './groupMetadata';
import { fetchQortalAppMetadata } from './qortalAppMetadata';
import { parseQortalAppOrWebsiteLink } from './qortalAppLinks';
import { fetchQTubeMetadata, parseQTubeLink } from './qtubeLinks';
import { parseSubscreenLink, fetchSubscreenTitle } from './subscreenLinks';
import { fetchSubwireArticle, parseSubwireArticleLink } from './subwireLinks';
import { parseTorqPostLink } from './quitterCompat';

declare const qortalRequest: (
  params: Record<string, unknown>
) => Promise<unknown>;

export interface RevLinkPreview {
  /** Short tag shown on the card, such as "Q-Tube" or "Web". */
  kind: string;
  title: string;
  /** A picture for the card: a thumbnail, poster, or app avatar. */
  image?: string;
}

const cache = new Map<string, Promise<RevLinkPreview>>();

function hostOf(url: string): string {
  try {
    return new URL(url).hostname.replace(/^www\./, '');
  } catch {
    return url;
  }
}

/** What a link is, without fetching anything. */
export function quickRevLinkPreview(url: string): RevLinkPreview {
  if (parseQTubeLink(url)) return { kind: 'Q-Tube', title: 'Video' };
  if (parseSubwireArticleLink(url))
    return { kind: 'Subwire', title: 'Article' };
  if (parseSubscreenLink(url)) return { kind: 'Subscreen', title: 'Watch' };
  if (parseGroupJoinLink(url)) return { kind: 'Q-Chat', title: 'Group' };
  const post = parseTorqPostLink(url);
  if (post) return { kind: 'Torq', title: `Post by ${post.name}` };
  const app = parseQortalAppOrWebsiteLink(url);
  if (app) {
    return {
      kind: app.service === 'WEBSITE' ? 'Website' : 'Q-App',
      title: app.name,
    };
  }
  return { kind: 'Web', title: hostOf(url) };
}

function readTitle(response: unknown): { title?: string; image?: string } {
  let data: unknown = response;
  if (typeof response === 'string') {
    try {
      data = JSON.parse(response);
    } catch {
      try {
        data = JSON.parse(atob(response));
      } catch {
        return {};
      }
    }
  }
  if (!data || typeof data !== 'object') return {};
  const record = data as Record<string, unknown>;
  const image =
    typeof record.videoImage === 'string' &&
    record.videoImage.startsWith('data:image/')
      ? record.videoImage
      : undefined;
  return {
    title: typeof record.title === 'string' ? record.title : undefined,
    image,
  };
}

async function load(url: string): Promise<RevLinkPreview> {
  const quick = quickRevLinkPreview(url);
  try {
    const video = parseQTubeLink(url);
    if (video) {
      const ref = await fetchQTubeMetadata(video);
      if (!ref) return quick;
      const details = readTitle(
        await qortalRequest({
          action: 'FETCH_QDN_RESOURCE',
          name: ref.name,
          service: 'DOCUMENT',
          identifier: ref.identifier,
        })
      );
      return {
        ...quick,
        title: details.title || quick.title,
        image: details.image,
      };
    }
    const article = parseSubwireArticleLink(url);
    if (article) {
      const preview = await fetchSubwireArticle(article);
      return preview
        ? {
            ...quick,
            title: preview.title || quick.title,
            image: preview.coverImage,
          }
        : quick;
    }
    const title = parseSubscreenLink(url);
    if (title) {
      const details = await fetchSubscreenTitle(title);
      return details
        ? {
            ...quick,
            title: details.title || quick.title,
            image: details.poster,
          }
        : quick;
    }
    const join = parseGroupJoinLink(url);
    if (join) {
      const group = await fetchGroupInfo(join.groupId);
      return group
        ? { ...quick, title: group.groupName || quick.title }
        : quick;
    }
    const app = parseQortalAppOrWebsiteLink(url);
    if (app) {
      const metadata = await fetchQortalAppMetadata(app.service, app.name);
      return metadata
        ? {
            ...quick,
            title: metadata.title || quick.title,
            image: metadata.avatarUrl || undefined,
          }
        : quick;
    }
  } catch {
    // The quick card is still useful when a loader fails.
  }
  return quick;
}

export function loadRevLinkPreview(url: string): Promise<RevLinkPreview> {
  let pending = cache.get(url);
  if (!pending) {
    pending = load(url);
    cache.set(url, pending);
  }
  return pending;
}

/** Tests. */
export function resetRevLinkPreviews() {
  cache.clear();
}
