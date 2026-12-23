import { Fragment, type ReactNode } from 'react';
import { InlineAppChip, InlineMention } from '../InlineMentions';
import { splitRevText } from '../../utils/revText';
import { inlineAppLink } from '../../utils/appMentions';
import { openContentLink } from '../../utils/openContentLink';

export interface RevWordsProps {
  text: string;
  onMention: (name: string) => void;
  /** Opens a #tag's page; without it tags are plain words. */
  onTag?: (tag: string) => void;
  /** Opens a qortal:// link; without it the link opens in a new tab. */
  onLink?: (url: string) => void;
}

// qortal:// links: an @ pick of a Q-App, website or widget goes in as one.
const QORTAL_LINK = /qortal:\/\/[^\s<>"']+/gi;

/**
 * Words from a Rev, its replies or its captions, written as posts show them:
 * @name with the person's picture, a Q-App, website or widget with its icon
 * and title, #tags as buttons. A tap on any of them stays with it, so a card
 * the words sit on doesn't open too.
 */
export function RevWords({ text, onMention, onTag, onLink }: RevWordsProps) {
  const open = (url: string) =>
    onLink ? onLink(url) : void openContentLink(url);
  const words = (part: string, key: string) =>
    splitRevText(part).map((segment, index) =>
      segment.kind === 'mention' ? (
        <InlineMention
          key={`${key}-${index}`}
          name={segment.name}
          onClick={(event) => {
            event.stopPropagation();
            onMention(segment.name);
          }}
        />
      ) : segment.kind === 'tag' && onTag ? (
        <button
          key={`${key}-${index}`}
          type="button"
          data-rev-tag={segment.tag}
          onClick={(event) => {
            event.stopPropagation();
            onTag(segment.tag);
          }}
        >
          {segment.value}
        </button>
      ) : (
        <Fragment key={`${key}-${index}`}>{segment.value}</Fragment>
      )
    );
  const nodes: ReactNode[] = [];
  let last = 0;
  for (const match of text.matchAll(QORTAL_LINK)) {
    const start = match.index ?? 0;
    if (start > last) nodes.push(...words(text.slice(last, start), `w${last}`));
    const app = inlineAppLink(match[0]);
    if (app) {
      nodes.push(
        <InlineAppChip
          key={`a${start}`}
          url={app.url}
          name={app.name}
          service={app.service}
          identifier={app.identifier}
          onOpen={(event) => {
            event.preventDefault();
            event.stopPropagation();
            open(app.url);
          }}
        />
      );
      if (app.trail) nodes.push(app.trail);
    } else {
      nodes.push(
        <button
          key={`l${start}`}
          type="button"
          onClick={(event) => {
            event.stopPropagation();
            open(match[0]);
          }}
        >
          {match[0]}
        </button>
      );
    }
    last = start + match[0].length;
  }
  if (last < text.length) nodes.push(...words(text.slice(last), `w${last}`));
  return <>{nodes}</>;
}
