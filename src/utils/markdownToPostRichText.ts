import {
  hasRichFormatting,
  sanitizePostRichText,
} from './postRichText';

function escapeHtml(value: string): string {
  return value
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;');
}

function restorePlaceholders(value: string, slots: string[]): string {
  return value.replace(/\u0000C(\d+)\u0000/g, (_, index) => slots[Number(index)] || '');
}

function inlineMarkdown(text: string): string {
  const slots: string[] = [];
  let value = escapeHtml(text);

  value = value.replace(/`([^`]+)`/g, (_, code) => {
    slots.push(code);
    return `\u0000C${slots.length - 1}\u0000`;
  });

  value = value.replace(/!\[([^\]]*)\]\(([^)]+)\)/g, (_, alt, url) => {
    return alt.trim() || url.trim();
  });

  value = value.replace(/\[([^\]]+)\]\(([^)]+)\)/g, (_, label, url) => {
    const href = String(url || '').trim();
    const title = String(label || '').trim();
    if (/^(https?:\/\/|qortal:\/\/)/i.test(href) && title && title !== href) {
      return `${title} ${href}`;
    }
    return title || href;
  });

  value = value.replace(/\+\+(.+?)\+\+/g, '<u>$1</u>');
  value = value.replace(/&lt;u&gt;([\s\S]+?)&lt;\/u&gt;/gi, '<u>$1</u>');

  value = value.replace(/\*\*\*(.+?)\*\*\*/g, '<b><i>$1</i></b>');
  value = value.replace(/___(.+?)___/g, '<b><i>$1</i></b>');
  value = value.replace(/\*\*(.+?)\*\*/g, '<b>$1</b>');
  value = value.replace(/__(.+?)__/g, '<b>$1</b>');
  value = value.replace(/(^|[^\w*])\*(?!\*)([^*\n]+?)\*(?!\*)(?!\w)/g, '$1<i>$2</i>');
  value = value.replace(/(^|[^\w_])_([^_\n]+?)_(?!\w)/g, '$1<i>$2</i>');
  value = value.replace(/~~(.+?)~~/g, '$1');

  return restorePlaceholders(value, slots);
}

function isDashListLine(line: string): boolean {
  return /^\s*[-–—]\s+/.test(line);
}

function isBulletListLine(line: string): boolean {
  return /^\s*[*•+]\s+/.test(line);
}

function isOrderedListLine(line: string): boolean {
  return /^\s*\d+\.\s+/.test(line);
}

function stripListMarker(line: string): string {
  return line
    .replace(/^\s*(?:[-–—*•+]|\d+\.)\s+/, '')
    .replace(/^\[(?: |x|X)\]\s+/, '');
}

function collectList(
  lines: string[],
  start: number,
  match: (line: string) => boolean
): { items: string[]; next: number } {
  const items: string[] = [];
  let index = start;
  while (index < lines.length && match(lines[index])) {
    items.push(`<li>${inlineMarkdown(stripListMarker(lines[index]))}</li>`);
    index += 1;
  }
  return { items, next: index };
}

export function extractClipboardHtml(html: string): string {
  const source = String(html || '');
  const fragment = source.match(
    /<!--StartFragment-->([\s\S]*?)<!--EndFragment-->/i
  );
  if (fragment) return fragment[1];
  if (typeof DOMParser === 'undefined') return source;
  const parsed = new DOMParser().parseFromString(source, 'text/html');
  return parsed.body?.innerHTML || source;
}

export function markdownToPostRichText(input: string): string {
  const lines = String(input || '').replace(/\r\n/g, '\n').split('\n');
  const blocks: string[] = [];
  // A text line ends with its own break, so the next line starts below it
  // and a blank line after it still shows as a gap.
  const pushLine = (html: string) => blocks.push(`${html}<br>`);
  let index = 0;

  while (index < lines.length) {
    const line = lines[index];

    if (!line.trim()) {
      blocks.push('<br>');
      index += 1;
      continue;
    }

    if (/^\s*```/.test(line)) {
      index += 1;
      const code: string[] = [];
      while (index < lines.length && !/^\s*```/.test(lines[index])) {
        code.push(escapeHtml(lines[index]));
        index += 1;
      }
      if (index < lines.length) index += 1;
      if (code.length) pushLine(code.join('<br>'));
      continue;
    }

    if (/^\s*(?:-{3,}|\*{3,}|_{3,})\s*$/.test(line)) {
      blocks.push('<br>');
      index += 1;
      continue;
    }

    const heading = line.match(/^\s*#{1,6}\s+(.+)$/);
    if (heading) {
      pushLine(`<b>${inlineMarkdown(heading[1])}</b>`);
      index += 1;
      continue;
    }

    if (/^\s*>\s?/.test(line)) {
      pushLine(inlineMarkdown(line.replace(/^\s*>\s?/, '')));
      index += 1;
      continue;
    }

    if (isOrderedListLine(line)) {
      const { items, next } = collectList(lines, index, isOrderedListLine);
      const first = Number(line.match(/^\s*(\d+)\./)?.[1] ?? 1);
      const start = first !== 1 ? ` start="${first}"` : '';
      blocks.push(`<ol${start}>${items.join('')}</ol>`);
      index = next;
      continue;
    }

    if (isDashListLine(line)) {
      const { items, next } = collectList(lines, index, isDashListLine);
      blocks.push(`<ul data-list="dash">${items.join('')}</ul>`);
      index = next;
      continue;
    }

    if (isBulletListLine(line)) {
      const { items, next } = collectList(lines, index, isBulletListLine);
      blocks.push(`<ul data-list="disc">${items.join('')}</ul>`);
      index = next;
      continue;
    }

    pushLine(inlineMarkdown(line));
    index += 1;
  }

  return sanitizePostRichText(blocks.join(''));
}

export function clipboardToPostRichHtml(plain: string, html = ''): string {
  const fromHtml = sanitizePostRichText(extractClipboardHtml(html));
  if (hasRichFormatting(fromHtml)) return fromHtml;
  return markdownToPostRichText(plain);
}

export function insertPostRichHtmlAtCursor(html: string): boolean {
  const selection = window.getSelection();
  if (!selection?.rangeCount) return false;
  const clean = sanitizePostRichText(html);
  if (!clean) return false;

  const range = selection.getRangeAt(0);
  range.deleteContents();

  const holder = document.createElement('div');
  holder.innerHTML = clean;
  const fragment = document.createDocumentFragment();
  let last: ChildNode | null = null;
  while (holder.firstChild) {
    last = holder.firstChild;
    fragment.appendChild(holder.firstChild);
  }
  range.insertNode(fragment);
  if (last) {
    const next = document.createRange();
    next.setStartAfter(last);
    next.collapse(true);
    selection.removeAllRanges();
    selection.addRange(next);
  }
  return true;
}
