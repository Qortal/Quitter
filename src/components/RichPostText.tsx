import { memo, useMemo, type MouseEvent, type ReactNode } from 'react';
import { styled } from '@mui/system';
import { InlineAppChip, InlineMention } from './InlineMentions';
import { inlineAppLink } from '../utils/appMentions';
import {
  orderedListStart,
  stripHiddenUrlsFromRichText,
} from '../utils/postRichText';

const INLINE_RE =
  /(^|[\s])(@\{[^}]+\}|@[a-zA-Z0-9_\u2800-]+|#\w+)|(https?:\/\/[^\s]+|qortal:\/\/[^\s]+)/g;

const Hashtag = styled('span')(({ theme }) => ({
  color: theme.palette.primary.main,
  fontWeight: 700,
  cursor: 'pointer',
}));

const LinkText = styled('span')(({ theme }) => ({
  color: theme.palette.primary.main,
  textDecoration: 'underline',
  cursor: 'pointer',
  wordBreak: 'break-all',
}));

const Rich = styled('div')(() => ({
  whiteSpace: 'pre-wrap',
  wordBreak: 'break-word',
  '& b, & strong': { fontWeight: 700 },
  '& i, & em': { fontStyle: 'italic' },
  '& u': { textDecoration: 'underline' },
  '& ul': {
    margin: '0.35em 0',
    paddingLeft: '1.3em',
    listStyleType: 'disc',
  },
  '& ul[data-list="dash"]': {
    listStyleType: 'none',
    paddingLeft: '1.15em',
  },
  '& ul[data-list="dash"] > li': {
    position: 'relative',
  },
  '& ul[data-list="dash"] > li::before': {
    content: '"–"',
    position: 'absolute',
    left: '-1em',
  },
  '& ol': {
    margin: '0.35em 0',
    paddingLeft: '1.4em',
  },
  '& li': {
    margin: '0.15em 0',
  },
  '& p': {
    margin: 0,
  },
  '& p + p': {
    marginTop: '0.75em',
  },
}));

type RichPostTextProps = {
  html: string;
  onHashtagClick: (event: MouseEvent, tag: string) => void;
  onMentionClick: (event: MouseEvent, tag: string) => void;
  onLinkClick: (event: MouseEvent, url: string) => void;
  onLinkContextMenu: (event: MouseEvent, url: string) => void;
  onQortalLinkClick: (event: MouseEvent, url: string) => void;
  shouldHideUrl: (url: string) => boolean;
};

function renderInline(
  text: string,
  keyPrefix: string,
  props: Omit<RichPostTextProps, 'html'>
): ReactNode[] {
  const nodes: ReactNode[] = [];
  let last = 0;
  let index = 0;
  const matches = Array.from(text.matchAll(INLINE_RE));
  for (const match of matches) {
    const full = match[0];
    const prefix = match[1] || '';
    const tag = match[2];
    const url = match[3];
    const start = match.index ?? 0;
    if (start > last) {
      nodes.push(text.slice(last, start));
    }
    if (prefix) nodes.push(prefix);
    if (tag?.startsWith('#')) {
      nodes.push(
        <Hashtag
          key={`${keyPrefix}-h-${index}`}
          data-post-control=""
          onClick={(event) => props.onHashtagClick(event, tag)}
        >
          {tag}
        </Hashtag>
      );
    } else if (tag?.startsWith('@')) {
      const name =
        tag.startsWith('@{') && tag.endsWith('}')
          ? tag.slice(2, -1)
          : tag.slice(1);
      nodes.push(
        <InlineMention
          key={`${keyPrefix}-m-${index}`}
          name={name}
          onClick={(event) => props.onMentionClick(event, tag)}
        />
      );
    } else if (url && !props.shouldHideUrl(url)) {
      const app = inlineAppLink(url);
      if (app) {
        nodes.push(
          <InlineAppChip
            key={`${keyPrefix}-a-${index}`}
            url={app.url}
            name={app.name}
            service={app.service}
            identifier={app.identifier}
            onOpen={(event) =>
              props.onQortalLinkClick(event as MouseEvent, app.url)
            }
          />
        );
        if (app.trail) nodes.push(app.trail);
      } else if (url.startsWith('qortal://')) {
        nodes.push(
          <LinkText
            key={`${keyPrefix}-q-${index}`}
            data-post-control=""
            data-post-link=""
            onPointerDown={(event) => event.stopPropagation()}
            onMouseDown={(event) => event.stopPropagation()}
            onTouchStart={(event) => event.stopPropagation()}
            onClick={(event) => props.onQortalLinkClick(event, url)}
            onContextMenu={(event) => event.stopPropagation()}
          >
            {url}
          </LinkText>
        );
      } else if (url.startsWith('http://') || url.startsWith('https://')) {
        nodes.push(
          <LinkText
            key={`${keyPrefix}-u-${index}`}
            data-post-control=""
            data-post-link=""
            onPointerDown={(event) => event.stopPropagation()}
            onMouseDown={(event) => event.stopPropagation()}
            onTouchStart={(event) => event.stopPropagation()}
            onClick={(event) => props.onLinkClick(event, url)}
            onContextMenu={(event) => props.onLinkContextMenu(event, url)}
          >
            {url}
          </LinkText>
        );
      } else {
        nodes.push(url);
      }
    }
    last = start + full.length;
    index += 1;
  }
  if (last < text.length) nodes.push(text.slice(last));
  return nodes;
}

function renderNode(
  node: Node,
  key: string,
  props: Omit<RichPostTextProps, 'html'>
): ReactNode {
  if (node.nodeType === Node.TEXT_NODE) {
    return renderInline(node.textContent || '', key, props);
  }
  if (node.nodeType !== Node.ELEMENT_NODE) return null;
  const el = node as Element;
  const children = Array.from(el.childNodes).map((child, index) =>
    renderNode(child, `${key}-${index}`, props)
  );
  const tag = el.tagName.toLowerCase();
  if (tag === 'br') return <br key={key} />;
  if (tag === 'b' || tag === 'strong') return <b key={key}>{children}</b>;
  if (tag === 'i' || tag === 'em') return <i key={key}>{children}</i>;
  if (tag === 'u') return <u key={key}>{children}</u>;
  if (tag === 'li') return <li key={key}>{children}</li>;
  if (tag === 'ul') {
    return (
      <ul key={key} data-list={el.getAttribute('data-list') || 'disc'}>
        {children}
      </ul>
    );
  }
  if (tag === 'ol') {
    const start = orderedListStart(el);
    return (
      <ol key={key} start={start !== 1 ? start : undefined}>
        {children}
      </ol>
    );
  }
  if (tag === 'p') return <p key={key}>{children}</p>;
  return <span key={key}>{children}</span>;
}

/**
 * Formatted post text. It's parsed once per text, not on every render of its
 * card; give it a `shouldHideUrl` that keeps its identity.
 */
export const RichPostText = memo(function RichPostText(
  props: RichPostTextProps
) {
  const { html, shouldHideUrl } = props;
  const nodes = useMemo(() => {
    const clean = stripHiddenUrlsFromRichText(html, shouldHideUrl);
    if (!clean) return null;
    const parsed = new DOMParser().parseFromString(
      `<div>${clean}</div>`,
      'text/html'
    );
    const root = parsed.body.firstElementChild;
    return root ? Array.from(root.childNodes) : null;
  }, [html, shouldHideUrl]);
  if (!nodes) return null;
  return (
    <Rich>
      {nodes.map((node, index) => renderNode(node, `r-${index}`, props))}
    </Rich>
  );
});
