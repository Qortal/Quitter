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

/** Turn Subwire image tokens back into data URLs, matching Subwire's reader. */
export function restoreSubwireImages(
  content: string,
  images: SubwireContentImage[] = []
): string {
  let restored = content;
  images.forEach((image, index) => {
    const src = String(image?.src || '').replace(/\s+/g, '');
    if (!src) return;
    const dataUrl = src.startsWith('data:')
      ? src
      : `data:image/webp;base64,${src}`;
    restored = restored.split(`subwire-image://${index}`).join(dataUrl);
  });
  return restored;
}

function inlineMarkdown(raw: string): string {
  const slots: string[] = [];
  const hold = (html: string) => {
    slots.push(html);
    return `\u0000${slots.length - 1}\u0000`;
  };

  let value = raw.replace(/!\[([^\]]*)\]\(([^)\s]+)\)/g, (_, alt, url) => {
    const source = String(url || '').trim();
    if (!safeImageUrl(source)) return hold(escapeHtml(String(alt || '')));
    return hold(
      `<img alt="${escapeHtml(String(alt || ''))}" src="${escapeHtml(source)}" />`
    );
  });

  value = value.replace(/\[([^\]]+)\]\(([^)\s]+)\)/g, (_, label, url) => {
    const href = String(url || '').trim();
    const text = escapeHtml(String(label || href));
    if (!safeLinkUrl(href)) return hold(text);
    const attr = href.startsWith('qortal://')
      ? `data-qortal-href="${escapeHtml(href)}"`
      : `href="${escapeHtml(href)}" target="_blank" rel="noopener noreferrer"`;
    return hold(`<a ${attr}>${text}</a>`);
  });

  value = value.replace(/`([^`]+)`/g, (_, code) =>
    hold(`<code>${escapeHtml(code)}</code>`)
  );

  value = escapeHtml(value).replace(
    /\u0000(\d+)\u0000/g,
    (_, index) => slots[Number(index)] || ''
  );
  value = value.replace(/\*\*([^*]+)\*\*/g, '<strong>$1</strong>');
  value = value.replace(/(^|[^*\s])\*([^*]+)\*/g, '$1<em>$2</em>');
  return value;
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
