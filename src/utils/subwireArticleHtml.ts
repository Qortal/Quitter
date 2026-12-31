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

/** Named entities authors and editors use; numeric ones are read in full. */
const NAMED_ENTITIES = new Map<string, string>([
  ['amp', '&'],
  ['lt', '<'],
  ['gt', '>'],
  ['quot', '"'],
  ['apos', "'"],
  ['nbsp', '\u00a0'],
  ['shy', '\u00ad'],
  ['ensp', '\u2002'],
  ['emsp', '\u2003'],
  ['thinsp', '\u2009'],
  ['zwnj', '\u200c'],
  ['zwj', '\u200d'],
  ['copy', '©'],
  ['reg', '®'],
  ['trade', '™'],
  ['hellip', '…'],
  ['mdash', '—'],
  ['ndash', '–'],
  ['minus', '−'],
  ['lsquo', '‘'],
  ['rsquo', '’'],
  ['sbquo', '‚'],
  ['ldquo', '“'],
  ['rdquo', '”'],
  ['bdquo', '„'],
  ['laquo', '«'],
  ['raquo', '»'],
  ['bull', '•'],
  ['middot', '·'],
  ['deg', '°'],
  ['plusmn', '±'],
  ['times', '×'],
  ['divide', '÷'],
  ['frac12', '½'],
  ['frac14', '¼'],
  ['frac34', '¾'],
  ['euro', '€'],
  ['pound', '£'],
  ['yen', '¥'],
  ['cent', '¢'],
  ['sect', '§'],
  ['para', '¶'],
  ['larr', '←'],
  ['rarr', '→'],
  ['uarr', '↑'],
  ['darr', '↓'],
  ['harr', '↔'],
  ['check', '✓'],
]);

/** The character that marks a held piece; never left in the page. */
const SLOT = '\uE000';
const SLOT_RE = /\uE000(\d+)\uE000/g;

function decodeEntity(body: string): string | null {
  if (body[0] !== '#') return NAMED_ENTITIES.get(body) ?? null;
  const hex = body[1] === 'x' || body[1] === 'X';
  const code = Number.parseInt(body.slice(hex ? 2 : 1), hex ? 16 : 10);
  // As Markdown readers do: no NUL, surrogates or code points past Unicode.
  // Nor the slot marker, which would otherwise pass for a held piece.
  if (
    !code ||
    code > 0x10ffff ||
    (code >= 0xd800 && code <= 0xdfff) ||
    code === SLOT.charCodeAt(0)
  ) {
    return '\uFFFD';
  }
  return String.fromCodePoint(code);
}

/**
 * A finished piece, held out of the text so nothing else reads its
 * characters. `html` goes into the page, `label` instead inside a link's
 * text, `text` into an attribute such as alt, and `raw` into a link or image
 * address (as Markdown reads it: escapes and entities decoded).
 */
interface Slot {
  html: string;
  text: string;
  raw: string;
  label?: string;
}

/**
 * Backslash escapes, code spans and entities, read left to right in one go
 * as Markdown does: an escaped backtick starts no code, and code keeps its
 * backslashes and ampersands as written. A code span's fence is a whole run
 * of backticks and closes on a run of the same length.
 */
const LITERAL_RE =
  /\\([!-/:-@[-`{-~])|(?<!`)(`+)(?!`)([\s\S]*?[^`])\2(?!`)|&(#\d{1,7}|#[xX][\da-fA-F]{1,6}|[A-Za-z][A-Za-z\d]{1,31});/g;

/** The only HTML an article may use: these tags, with no attributes, in pairs. */
const PAIRED_TAG_RE = /<(u|sup|sub|i|b)>([\s\S]*?)<\/\1>/gi;
const BREAK_TAG_RE = /<br\s*\/?>/gi;

const IMAGE_RE = /!\[([^\]]*)\]\(([^)\s]+)(?:\s+"[^"]*")?\)/g;
const LINK_RE =
  /\[([^\]]+)\]\(\s*<?((?:[^()\s<>]|\([^()\s]*\))+)>?(?:\s+"[^"]*")?\s*\)/g;
const AUTOLINK_RE = /<((?:https?|qortal):\/\/[^\s<>]+)>/gi;

function codeSlot(raw: string, content: string): Slot {
  let code = content.replace(/\n/g, ' ');
  // `` `a` `` is written with spaces inside the fence; they are not code.
  if (code.length > 2 && /^ [\s\S]* $/.test(code) && /[^ ]/.test(code)) {
    code = code.slice(1, -1);
  }
  const html = `<code>${escapeHtml(code)}</code>`;
  // A Qortal link written as code still opens, as it would in a post.
  const url = code.trim();
  if (!/^qortal:\/\/\S+$/i.test(url)) return { html, text: code, raw };
  return { html: linkHtml(url, html), label: html, text: code, raw };
}

const PUNCTUATION_RE = /[\p{P}\p{S}\uE000]/u;
const SPACE_RE = /\s/u;

interface Delimiter {
  char: string;
  count: number;
  length: number;
  canOpen: boolean;
  canClose: boolean;
  open: string[];
  close: string[];
}

function charBefore(text: string, index: number): string {
  if (index <= 0) return ' ';
  const code = text.charCodeAt(index - 1);
  const low = code >= 0xdc00 && code <= 0xdfff;
  return low && index >= 2 ? text.slice(index - 2, index) : text[index - 1];
}

function charAfter(text: string, index: number): string {
  const code = text.codePointAt(index);
  return code === undefined ? ' ' : String.fromCodePoint(code);
}

/**
 * `*em*`, `_em_`, `**strong**`, `__strong__` and `~~del~~` on escaped text,
 * by Markdown's delimiter rules: a run opens when it leans on the word after
 * it and closes when it leans on the word before, and `_` never opens or
 * closes inside a word, so snake_case stays as written. Held pieces count as
 * punctuation, as the brackets and backticks they replaced did.
 */
function emphasis(text: string): string {
  const parts: Array<string | Delimiter> = [];
  let last = 0;
  for (const match of text.matchAll(/\*+|_+|~+/g)) {
    const start = match.index ?? 0;
    const run = match[0];
    const char = run[0];
    const before = charBefore(text, start);
    const after = charAfter(text, start + run.length);
    const spaceBefore = SPACE_RE.test(before);
    const spaceAfter = SPACE_RE.test(after);
    const punctBefore = PUNCTUATION_RE.test(before);
    const punctAfter = PUNCTUATION_RE.test(after);
    const left = !spaceAfter && (!punctAfter || spaceBefore || punctBefore);
    const right = !spaceBefore && (!punctBefore || spaceAfter || punctAfter);
    let canOpen = left;
    let canClose = right;
    if (char === '_') {
      canOpen = left && (!right || punctBefore);
      canClose = right && (!left || punctAfter);
    } else if (char === '~' && run.length !== 2) {
      canOpen = false;
      canClose = false;
    }
    if (start > last) parts.push(text.slice(last, start));
    parts.push({
      char,
      count: run.length,
      length: run.length,
      canOpen,
      canClose,
      open: [],
      close: [],
    });
    last = start + run.length;
  }
  if (last === 0) return text;
  if (last < text.length) parts.push(text.slice(last));

  // Where the search for an opener stopped last time, per kind of closer,
  // so a long run of unmatched marks stays quick.
  const floors = new Map<string, number>();
  parts.forEach((closer, closerIndex) => {
    if (typeof closer === 'string' || !closer.canClose) return;
    const key = `${closer.char}${closer.canOpen}${
      closer.char === '~' ? closer.length : closer.length % 3
    }`;
    while (closer.count > 0) {
      let opener: Delimiter | null = null;
      let openerIndex = closerIndex - 1;
      for (; openerIndex > (floors.get(key) ?? -1); openerIndex -= 1) {
        const part = parts[openerIndex];
        if (typeof part === 'string' || part.char !== closer.char) continue;
        if (!part.canOpen || part.count === 0) continue;
        if (closer.char === '~') {
          if (part.count === 2 && closer.count === 2) opener = part;
        } else if (
          !(
            (part.canClose || closer.canOpen) &&
            (part.length + closer.length) % 3 === 0 &&
            !(part.length % 3 === 0 && closer.length % 3 === 0)
          )
        ) {
          opener = part;
        }
        if (opener) break;
      }
      if (!opener) {
        floors.set(key, closerIndex - 1);
        break;
      }
      const use =
        closer.char === '~' || (opener.count >= 2 && closer.count >= 2) ? 2 : 1;
      const tag = closer.char === '~' ? 'del' : use === 2 ? 'strong' : 'em';
      opener.count -= use;
      closer.count -= use;
      opener.open.unshift(`<${tag}>`);
      closer.close.push(`</${tag}>`);
      // Marks between the pair can no longer pair with anything.
      for (let index = openerIndex + 1; index < closerIndex; index += 1) {
        const part = parts[index];
        if (typeof part === 'string') continue;
        part.canOpen = false;
        part.canClose = false;
      }
    }
  });

  return parts
    .map((part) =>
      typeof part === 'string'
        ? part
        : `${part.close.join('')}${part.char.repeat(part.count)}${part.open.join('')}`
    )
    .join('');
}

function inlineMarkdown(markdown: string): string {
  const slots: Slot[] = [];
  const hold = (slot: Slot) => {
    slots.push(slot);
    return `${SLOT}${slots.length - 1}${SLOT}`;
  };
  const resolve = (value: string, as: 'html' | 'label' | 'text' | 'raw') =>
    value.replace(SLOT_RE, (_, index) => {
      const slot = slots[Number(index)];
      if (!slot) return '';
      return as === 'label' ? (slot.label ?? slot.html) : slot[as];
    });
  // Escape first, then add emphasis, then put the held pieces back in.
  const toHtml = (value: string, as: 'html' | 'label' = 'html') =>
    resolve(emphasis(escapeHtml(value)), as);
  const plainText = (value: string) =>
    resolve(value, 'text').replace(/\s+/g, ' ').trim();

  // An author can't write the marker: it would pass for a held piece.
  let value = markdown.replace(/\uE000/g, '');

  value = value.replace(
    LITERAL_RE,
    (
      match: string,
      escaped?: string,
      fence?: string,
      code?: string,
      entity?: string
    ) => {
      if (escaped) {
        return hold({ html: escapeHtml(escaped), text: escaped, raw: escaped });
      }
      if (fence && code) return hold(codeSlot(match, code));
      const char = entity ? decodeEntity(entity) : null;
      if (char === null) return match;
      return hold({ html: escapeHtml(char), text: char, raw: char });
    }
  );

  // Tags pair up inside out; an unpaired one stays as text.
  for (let pass = 0; pass < 8; pass += 1) {
    const next = value.replace(
      PAIRED_TAG_RE,
      (_, tag: string, inner: string) => {
        const name = tag.toLowerCase();
        return `${hold({ html: `<${name}>`, text: '', raw: `<${tag}>` })}${inner}${hold({ html: `</${name}>`, text: '', raw: `</${tag}>` })}`;
      }
    );
    if (next === value) break;
    value = next;
  }
  value = value.replace(BREAK_TAG_RE, (match: string) =>
    hold({ html: '<br />', text: ' ', raw: match })
  );

  value = value.replace(IMAGE_RE, (match: string, alt: string, url: string) => {
    const src = resolve(url, 'raw').trim();
    const text = plainText(alt);
    if (!safeImageUrl(src)) {
      return hold({ html: escapeHtml(text), text, raw: match });
    }
    return hold({
      html: `<img alt="${escapeHtml(text)}" src="${escapeHtml(src)}" />`,
      text,
      raw: match,
    });
  });

  value = value.replace(
    LINK_RE,
    (match: string, label: string, url: string) => {
      const href = resolve(url, 'raw').trim();
      const html = toHtml(label, 'label');
      return hold({
        html: safeLinkUrl(href) ? linkHtml(href, html) : html,
        label: html,
        text: plainText(label),
        raw: match,
      });
    }
  );

  value = value.replace(AUTOLINK_RE, (match: string, url: string) => {
    const href = resolve(url, 'raw');
    return hold({
      html: linkHtml(href, escapeHtml(href)),
      text: href,
      raw: match,
    });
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
    return (
      hold({ html: linkHtml(href, escapeHtml(url)), text: url, raw: url }) +
      trail
    );
  });

  // Emphasis runs before the held pieces return, so it never reaches a link's href.
  return toHtml(value);
}

function paragraph(text: string): string {
  const trimmed = text.trim();
  if (/^data:image\//i.test(trimmed)) {
    return `<img alt="" src="${escapeHtml(trimmed)}" />`;
  }
  return `<p>${inlineMarkdown(trimmed).replace(/\n/g, '<br />')}</p>`;
}

const HEADING_RE = /^(#{1,6})\s+(.+)$/;
const FENCE_RE = /^\s*(`{3,})/;
const QUOTE_RE = /^>\s?/;
/** `---`, `***` or `___` (spaces between allowed) on a line of its own. */
const RULE_RE = /^ {0,3}([-*_])(?:[ \t]*\1){2,}[ \t]*$/;
/** `===` or `---` under text makes that text a heading. */
const UNDERLINE_RE = /^ {0,3}(=+|-+)[ \t]*$/;
/** `-`, `*` or `+`, or a number with `.` or `)`, then a space. */
const LIST_ITEM_RE = /^([ \t]*)([-*+]|\d{1,9}[.)])[ \t]+(.*)$/;
/** `[ ]` or `[x]` opening a list item. */
const TASK_RE = /^\[([ xX])\](?:[ \t]+|$)/;

function startsBlock(line: string): boolean {
  return (
    HEADING_RE.test(line) ||
    FENCE_RE.test(line) ||
    QUOTE_RE.test(line) ||
    RULE_RE.test(line) ||
    LIST_ITEM_RE.test(line)
  );
}

function indentWidth(line: string): number {
  let width = 0;
  for (const char of /^[ \t]*/.exec(line)?.[0] ?? '') {
    width = char === '\t' ? width + 4 - (width % 4) : width + 1;
  }
  return width;
}

interface ListLine {
  indent: number;
  ordered: boolean;
  start: number;
  lines: string[];
}

interface ListNode {
  ordered: boolean;
  start: number;
  indent: number;
  items: Array<{ lines: string[]; lists: ListNode[] }>;
}

/**
 * Reads one list from `start`. Blank lines between items keep it one list.
 * A line indented under an item continues it (after a blank line, as a new
 * paragraph), and so does an unindented line right below one, as Markdown
 * reads it. The other kind of list at the outer level starts a new list.
 */
function readListItems(lines: string[], start: number) {
  const items: ListLine[] = [];
  let index = start;
  let blank = false;
  while (index < lines.length) {
    const line = lines[index];
    if (!line.trim()) {
      blank = true;
      index += 1;
      continue;
    }
    if (RULE_RE.test(line)) break;
    const indent = indentWidth(line);
    const marker = LIST_ITEM_RE.exec(line);
    if (marker) {
      const ordered = /\d/.test(marker[2]);
      const outer = items.length > 0 && indent < items[0].indent + 2;
      if (outer && ordered !== items[0].ordered) break;
      items.push({
        indent,
        ordered,
        start: ordered ? Number.parseInt(marker[2], 10) : 1,
        lines: [marker[3].trim()],
      });
    } else if (!blank) {
      if (startsBlock(line)) break;
      items[items.length - 1].lines.push(line.trim());
    } else {
      let owner: ListLine | undefined;
      for (let at = items.length - 1; at >= 0 && !owner; at -= 1) {
        if (indent >= items[at].indent + 2) owner = items[at];
      }
      if (!owner) break;
      owner.lines.push('', line.trim());
    }
    blank = false;
    index += 1;
  }
  return { items, next: index };
}

/** Items indented 2 or more spaces past the item above make a nested list. */
function nestLists(items: ListLine[]): ListNode {
  const newList = (item: ListLine): ListNode => ({
    ordered: item.ordered,
    start: item.start,
    indent: item.indent,
    items: [],
  });
  const root = newList(items[0]);
  const stack = [root];
  for (const item of items) {
    while (
      stack.length > 1 &&
      item.indent < stack[stack.length - 2].indent + 2
    ) {
      stack.pop();
    }
    let list = stack[stack.length - 1];
    const above = list.items[list.items.length - 1];
    if (above && item.indent >= list.indent + 2) {
      list = newList(item);
      above.lists.push(list);
      stack.push(list);
    } else if (item.ordered !== list.ordered && stack.length > 1) {
      // The other kind of list at the same depth sits beside this one.
      const parent = stack[stack.length - 2];
      list = newList(item);
      parent.items[parent.items.length - 1].lists.push(list);
      stack[stack.length - 1] = list;
    }
    list.items.push({ lines: item.lines, lists: [] });
  }
  return root;
}

function listHtml(list: ListNode): string {
  const tag = list.ordered ? 'ol' : 'ul';
  const start =
    list.ordered && list.start !== 1 ? ` start="${list.start}"` : '';
  const items = list.items.map(({ lines, lists }) => {
    const task = TASK_RE.exec(lines[0]);
    const text = [task ? lines[0].slice(task[0].length) : lines[0]]
      .concat(lines.slice(1))
      .join('\n');
    const paragraphs = text
      .split(/\n{2,}/)
      .map((part) => inlineMarkdown(part.trim()).replace(/\n/g, '<br />'));
    let attrs = '';
    if (task) {
      const done = task[1] !== ' ';
      attrs = ` data-task="${done ? 'done' : 'open'}"`;
      paragraphs[0] = `${done ? '☑' : '☐'} ${paragraphs[0]}`;
    }
    const body =
      paragraphs.length > 1
        ? paragraphs.map((part) => `<p>${part}</p>`).join('')
        : paragraphs[0];
    return `<li${attrs}>${body}${lists.map(listHtml).join('')}</li>`;
  });
  return `<${tag}${start}>${items.join('')}</${tag}>`;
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

    const heading = HEADING_RE.exec(line);
    if (heading) {
      const level = heading[1].length;
      blocks.push(`<h${level}>${inlineMarkdown(heading[2].trim())}</h${level}>`);
      index += 1;
      continue;
    }

    const fence = FENCE_RE.exec(line);
    if (fence) {
      // A fence closes on a bare run of at least as many backticks, so code
      // that holds ``` is written inside a longer fence.
      const closes = (item: string) =>
        (/^\s*(`{3,})\s*$/.exec(item)?.[1].length ?? 0) >= fence[1].length;
      index += 1;
      const code = collect((item) => !closes(item));
      if (index < lines.length) index += 1;
      blocks.push(`<pre><code>${escapeHtml(code.join('\n'))}</code></pre>`);
      continue;
    }

    if (RULE_RE.test(line)) {
      blocks.push('<hr />');
      index += 1;
      continue;
    }

    if (QUOTE_RE.test(line)) {
      const quoted = collect((item) => QUOTE_RE.test(item)).map((item) =>
        item.replace(QUOTE_RE, '')
      );
      blocks.push(`<blockquote>${paragraph(quoted.join('\n'))}</blockquote>`);
      continue;
    }

    if (LIST_ITEM_RE.test(line)) {
      const list = readListItems(lines, index);
      blocks.push(listHtml(nestLists(list.items)));
      index = list.next;
      continue;
    }

    const text = [line];
    let level = 0;
    index += 1;
    while (index < lines.length && lines[index].trim()) {
      const underline = UNDERLINE_RE.exec(lines[index]);
      if (underline) {
        level = underline[1][0] === '=' ? 1 : 2;
        index += 1;
        break;
      }
      if (startsBlock(lines[index])) break;
      text.push(lines[index]);
      index += 1;
    }
    if (level) {
      const html = inlineMarkdown(text.join('\n').trim());
      blocks.push(`<h${level}>${html.replace(/\n/g, '<br />')}</h${level}>`);
    } else {
      blocks.push(paragraph(text.join('\n')));
    }
  }

  return blocks.join('');
}
