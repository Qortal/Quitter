/**
 * What a QDN publish shows as inside its chain card: the card Torq already
 * has for that app's links, when there is one.
 */

import { parseRichQAppLink, type RichQAppLink } from './qappRichLinks';
import { isQTubeIdentifier } from './qtubeLinks';

export type PublishedThing =
  /** An app or a website: its app card. */
  | { kind: 'app'; url: string }
  /** Something a Q-App card shows: a crowdfund, a blog post, a song. */
  | { kind: 'rich'; link: RichQAppLink }
  | { kind: 'qtube' }
  | { kind: 'unknown' };

function part(value: string): string {
  return encodeURIComponent(value);
}

function rich(url: string): PublishedThing {
  const link = parseRichQAppLink(url);
  return link ? { kind: 'rich', link } : { kind: 'unknown' };
}

export function publishedThing(
  service: string,
  name: string,
  identifier: string
): PublishedThing {
  if (service === 'APP' || service === 'WEBSITE') {
    return { kind: 'app', url: `qortal://${service}/${part(name)}` };
  }
  if (service === 'DOCUMENT' && identifier.startsWith('q-fund_crowdfund_')) {
    return rich(
      `qortal://APP/Q-Fund/crowdfund/${part(name)}/${part(identifier)}`
    );
  }
  const blogPost = /^q-blog-(.+?)-post-(.+)$/.exec(identifier);
  if (service === 'BLOG_POST' && blogPost) {
    return rich(
      `qortal://APP/Q-Blog/${part(name)}/${part(blogPost[1])}/${part(blogPost[2])}`
    );
  }
  if (service === 'AUDIO' && identifier.startsWith('enjoymusic_song_')) {
    return rich(`qortal://APP/Q-Music/songs/${part(name)}/${part(identifier)}`);
  }
  if (service === 'JSON' && identifier === 'linqs_profile') {
    return rich(`qortal://APP/Linqs/${part(name)}`);
  }
  if (service === 'JSON' && identifier === 'qworld_area_v1') {
    return rich(`qortal://APP/Qortal%20World/island/${part(name)}`);
  }
  const coopProject = /^coop_project_(.+)$/.exec(identifier);
  if (service === 'DOCUMENT' && coopProject) {
    return rich(
      `qortal://APP/Cooperate/#/project/${part(name)}/${part(coopProject[1])}`
    );
  }
  const bounty = /^qbounty-b-([a-f0-9]+)$/.exec(identifier);
  if (service === 'DOCUMENT' && bounty) {
    return rich(`qortal://APP/QBounty/?b=${bounty[1]}`);
  }
  if (
    (service === 'DOCUMENT' || service === 'VIDEO') &&
    isQTubeIdentifier(identifier)
  ) {
    return { kind: 'qtube' };
  }
  return { kind: 'unknown' };
}

/** "152 KB", from bytes. */
export function formatBytes(bytes: number): string {
  if (!(bytes > 0)) return '';
  const units = ['bytes', 'KB', 'MB', 'GB'];
  let value = bytes;
  let unit = 0;
  while (value >= 1024 && unit < units.length - 1) {
    value /= 1024;
    unit += 1;
  }
  const shown =
    unit === 0 || value >= 10 ? Math.round(value) : Number(value.toFixed(1));
  return `${shown} ${units[unit]}`;
}

/** Q-Tube starts its descriptions with `**category:…**`: not for reading. */
export function readableDescription(description: string): string {
  return description.replace(/^\*\*[^*]*\*\*\s*/, '').trim();
}
