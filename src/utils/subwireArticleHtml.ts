import { contentLinkTitle } from './contentLinks';

export interface SubwireContentImage {
  src?: string;
}

function escapeHtml(value: string): string {
  return value
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

function safeImageUrl(url: string): boolean {
  return (
    /^data:image\//i.test(url) ||
    /^https?:\/\//i.test(url) ||
    /^\/arbitrary\//i.test(url)
  );
}

function safeLinkUrl(url: string): boolean {
  return /^(https?:\/\/|qortal:\/\/)/i.test(url);
}

/** Bare URLs in text, as Subwire's reader links them, plus `www.` hosts. */
const BARE_URL_RE =
  /(?<![\w/.@-])(?:qortal:\/\/|https?:\/\/|www\.)[^\s<>"'`\uE000]+/gi;
/** Sentence punctuation and emphasis marks that end a sentence, not a URL. */
const URL_TRAIL_RE = /[.,;:!?)\]'"…*_~]+$/;

function linkHtml(href: string, label: string): string {
  return `<a href="${escapeHtml(href)}" target="_blank" rel="noopener noreferrer" title="${escapeHtml(contentLinkTitle(href))}">${label}</a>`;
}

/**
 * Turn Subwire image tokens back into data URLs, matching Subwire's reader.
 * Each token is read whole: replacing `subwire-image://1` as text also hit
 * the start of `subwire-image://10` and up, so pictures past the tenth broke.
 */
export function restoreSubwireImages(
  content: string,
  images: SubwireContentImage[] = []
): string {
  return content.replace(/subwire-image:\/\/(\d+)/g, (token, index) => {
    const src = String(images[Number(index)]?.src || '').replace(/\s+/g, '');
    if (!src) return token;
    return src.startsWith('data:') ? src : `data:image/webp;base64,${src}`;
  });
}

function inlineMarkdown(raw: string): string {
  const slots: string[] = [];
  const hold = (html: string) => {
    slots.push(html);
    return `\uE000${slots.length - 1}\uE000`;
  };

  let value = raw.replace(/!\[([^\]]*)\]\(([^)\s]+)\)/g, (_, alt, url) => {
    const source = String(url || '').trim();
    if (!safeImageUrl(source)) return hold(escapeHtml(String(alt || '')));
    return hold(
      `<img alt="${escapeHtml(String(alt || ''))}" src="${escapeHtml(source)}" />`
    );
  });

  value = value.replace(
    /\[([^\]]+)\]\(\s*<?((?:[^()\s<>]|\([^()\s]*\))+)>?(?:\s+"[^"]*")?\s*\)/g,
    (_, label, url) => {
      const href = String(url || '').trim();
      const text = escapeHtml(String(label || href));
      return hold(safeLinkUrl(href) ? linkHtml(href, text) : text);
    }
  );

  value = value.replace(
    /<((?:https?|qortal):\/\/[^\s<>]+)>/gi,
    (_, url: string) => hold(linkHtml(url, escapeHtml(url)))
  );

  value = value.replace(/`([^`]+)`/g, (_, code: string) => {
    const html = `<code>${escapeHtml(code)}</code>`;
    // A Qortal link written as code still opens, as it would in a post.
    const url = code.trim();
    return hold(/^qortal:\/\/\S+$/i.test(url) ? linkHtml(url, html) : html);
  });

  value = value.replace(BARE_URL_RE, (match: string) => {
    let trail = URL_TRAIL_RE.exec(match)?.[0] || '';
    let url = match.slice(0, match.length - trail.length);
    // Keep the closing bracket of a URL like /wiki/Qortal_(blockchain).
    while (
      trail.startsWith(')') &&
      url.split('(').length > url.split(')').length
    ) {
      url += ')';
      trail = trail.slice(1);
    }
    if (!/^(?:(?:https?|qortal):\/\/|www\.)[^/.]/i.test(url)) return match;
    const href = /^www\./i.test(url) ? `https://${url}` : url;
    return hold(linkHtml(href, escapeHtml(url))) + trail;
  });

  // Emphasis runs before the held pieces return, so it never reaches a link's href.
  value = escapeHtml(value);
  value = value.replace(/\*\*([^*]+)\*\*/g, '<strong>$1</strong>');
  value = value.replace(/(^|[^*\s])\*([^*]+)\*/g, '$1<em>$2</em>');
  return value.replace(
    /\uE000(\d+)\uE000/g,
    (_, index) => slots[Number(index)] || ''
  );
}

function paragraph(text: string): string {
  const trimmed = text.trim();
  if (/^data:image\//i.test(trimmed)) {
    return `<img alt="" src="${escapeHtml(trimmed)}" />`;
  }
  return `<p>${inlineMarkdown(trimmed).replace(/\n/g, '<br />')}</p>`;
}

/** Article markdown to HTML. Only safe tags and image/link URLs are emitted. */
export function renderSubwireArticleHtml(markdown: string): string {
  const lines = String(markdown || '').replace(/\r\n/g, '\n').split('\n');
  const blocks: string[] = [];
  let index = 0;

  const collect = (test: (line: string) => boolean) => {
    const chunk: string[] = [];
    while (index < lines.length && test(lines[index])) {
      chunk.push(lines[index]);
      index += 1;
    }
    return chunk;
  };

  while (index < lines.length) {
    const line = lines[index];
    if (!line.trim()) {
      index += 1;
      continue;
    }

    const heading = /^(#{1,3})\s+(.+)$/.exec(line);
    if (heading) {
      const level = heading[1].length;
      blocks.push(`<h${level}>${inlineMarkdown(heading[2].trim())}</h${level}>`);
      index += 1;
      continue;
    }

    if (line.trim().startsWith('```')) {
      index += 1;
      const code = collect((item) => !item.trim().startsWith('```'));
      if (index < lines.length && lines[index].trim().startsWith('```')) index += 1;
      blocks.push(`<pre><code>${escapeHtml(code.join('\n'))}</code></pre>`);
      continue;
    }

    if (/^>\s?/.test(line)) {
      const quoted = collect((item) => /^>\s?/.test(item)).map((item) =>
        item.replace(/^>\s?/, '')
      );
      blocks.push(`<blockquote>${paragraph(quoted.join('\n'))}</blockquote>`);
      continue;
    }

    if (/^\s*([-*]|\d+\.)\s+/.test(line)) {
      const items = collect((item) => /^\s*([-*]|\d+\.)\s+/.test(item));
      const ordered = /^\s*\d+\.\s+/.test(items[0]);
      const tag = ordered ? 'ol' : 'ul';
      const body = items
        .map((item) => item.replace(/^\s*([-*]|\d+\.)\s+/, ''))
        .map((item) => `<li>${inlineMarkdown(item)}</li>`)
        .join('');
      blocks.push(`<${tag}>${body}</${tag}>`);
      continue;
    }

    const text = collect(
      (item) =>
        Boolean(item.trim()) &&
        !/^(#{1,3})\s+/.test(item) &&
        !item.trim().startsWith('```') &&
        !/^>\s?/.test(item) &&
        !/^\s*([-*]|\d+\.)\s+/.test(item)
    );
    blocks.push(paragraph(text.join('\n')));
  }

  return blocks.join('');
}
