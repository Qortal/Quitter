import { Fragment, useMemo, type ReactNode } from 'react';
import { GroupInviteEmbeds } from './GroupInviteEmbed';
import { SubwireArticleEmbeds } from './SubwireArticleEmbed';
import { ChainEmbeds } from './chain/ChainEmbed';
import { QortalAppEmbeds, findQshareShareLinks } from './QortalAppEmbed';
import { findGroupJoinLinks } from '../utils/qortalGroupLinks';
import { findChainLinks } from '../utils/chainLinks';
import { findQortalAppOrWebsiteLinks } from '../utils/qortalAppLinks';
import { findQTubeChannelLinks } from '../utils/qtubeLinks';
import { findSubwireArticleLinks } from '../utils/subwireLinks';
import { isEmbeddableVideoLink } from '../utils/quitterCompat';
import { isPlainQortalLink } from '../utils/plainQortalLinks';

interface CardEmbedOptions {
  plainLinks?: string[];
  /** Show Q-Share share links as cards. See QortalAppEmbeds. */
  withQshareShares?: boolean;
  /**
   * Links an older post attached as its videos (a Subscreen title): they
   * show with the video. See subscreenVideoLinks.
   */
  videoLinks?: string[];
}

/**
 * Every link in the text that shows as a card, in the order the text has
 * them. The text is what carries the author's order, for every reader.
 */
export function cardEmbedUrls(
  source: string,
  { plainLinks, withQshareShares = false, videoLinks }: CardEmbedOptions = {}
): string[] {
  const positions = new Map<string, number>();
  for (const match of source.matchAll(/qortal:\/\/[^\s<>"']+/gi)) {
    const url = match[0].replace(/[.,;:!?)\]]+$/, '');
    if (!positions.has(url)) positions.set(url, match.index);
  }
  const place = (url: string) => positions.get(url) ?? Infinity;
  const urls = new Set(
    [
      ...findGroupJoinLinks(source),
      ...findChainLinks(source),
      ...findSubwireArticleLinks(source),
      ...findQTubeChannelLinks(source),
      ...(withQshareShares ? findQshareShareLinks(source) : []),
      ...findQortalAppOrWebsiteLinks(source).filter(
        (link) => !isEmbeddableVideoLink(link.url)
      ),
    ]
      .map((link) => link.url)
      .filter(
        (url) =>
          !isPlainQortalLink(url, plainLinks) && !videoLinks?.includes(url)
      )
  );
  return [...urls].sort((a, b) => place(a) - place(b));
}

/** The card for one link, whichever kind of card that link gets. */
export function CardEmbed({
  url,
  plainLinks,
  withQshareShares,
  onDismiss,
  onUserClick,
}: CardEmbedOptions & {
  url: string;
  onDismiss?: (url: string) => void;
  onUserClick?: (userName: string) => void;
}) {
  return (
    <>
      <GroupInviteEmbeds
        source={url}
        plainLinks={plainLinks}
        onDismiss={onDismiss}
      />
      <SubwireArticleEmbeds
        source={url}
        plainLinks={plainLinks}
        onDismiss={onDismiss}
        onUserClick={onUserClick}
      />
      <ChainEmbeds
        source={url}
        plainLinks={plainLinks}
        onDismiss={onDismiss}
        onUserClick={onUserClick}
      />
      <QortalAppEmbeds
        source={url}
        plainLinks={plainLinks}
        onDismiss={onDismiss}
        withQshareShares={withQshareShares}
      />
    </>
  );
}

/** A post's link cards, in the order its author put them. */
export function CardEmbeds({
  source,
  plainLinks,
  withQshareShares,
  onUserClick,
  underCard,
}: CardEmbedOptions & {
  source: string;
  onUserClick?: (userName: string) => void;
  /** What the author wrote under the card at this place. */
  underCard?: (index: number) => ReactNode;
}) {
  const urls = useMemo(
    () => cardEmbedUrls(source, { plainLinks, withQshareShares }),
    [plainLinks, source, withQshareShares]
  );
  return (
    <>
      {urls.map((url, index) => (
        <Fragment key={url}>
          <CardEmbed
            url={url}
            plainLinks={plainLinks}
            withQshareShares={withQshareShares}
            onUserClick={onUserClick}
          />
          {underCard?.(index)}
        </Fragment>
      ))}
    </>
  );
}
