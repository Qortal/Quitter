import { createComposerChip } from './composerChips';
import {
  extractMentionQuery,
  hashtagAtCaret,
  mentionWordAfterCaret,
} from './mentionSearch';
import {
  elementToPlainText,
  getPlainTextOffset,
  parentElementAtPlainOffset,
  plainTextBeforeRange,
  plainTextPoint,
  setPlainTextCaret,
} from './contentEditableText';

/**
 * `richTextAfter` holds the text under each card, in order, with this empty
 * tag between them. A Torq that doesn't know it just shows them together.
 */
const CARD_GAP_TAG = 'TORQ-CARD';
const CARD_GAP_MARK = '<torq-card></torq-card>';

export function joinRichCardGaps(parts: string[]): string {
  return parts.join(CARD_GAP_MARK);
}

/** Plain text as HTML, for a place that holds HTML. */
export function plainTextToRichHtml(text: string): string {
  return text
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/\n/g, '<br>');
}

export function splitRichCardGaps(html: string | null | undefined): string[] {
  return String(html || '').split(CARD_GAP_MARK);
}

/** Letters and digits only, lower case: the words, whatever the markup. */
function wordKey(text: string): string {
  return text.replace(/[^\p{L}\p{N}]+/gu, '').toLowerCase();
}

function htmlWords(html: string): string {
  return String(html || '')
    .replace(/<[^>]*>/g, ' ')
    .replace(/&nbsp;/g, ' ')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'")
    .replace(/&amp;/g, '&');
}

/**
 * Whether formatted text already holds a piece of a post's plain text. A
 * post pasted whole keeps all its words in its formatted text, even those
 * under a card the post box made from a link inside it, so that piece must
 * not show a second time under the card. Compared on letters and digits
 * alone, since list dashes and line breaks differ between the two.
 */
export function richTextHolds(html: string, plain: string): boolean {
  const piece = wordKey(plain);
  if (!piece) return true;
  const rich = wordKey(htmlWords(html));
  // A short piece could turn up anywhere: it must be how the text ends.
  return piece.length >= 12
    ? rich.includes(piece.slice(0, 60))
    : rich.endsWith(piece);
}

const ALLOWED_TAGS = new Set([
  'B',
  'STRONG',
  'I',
  'EM',
  'U',
  'UL',
  'OL',
  'LI',
  'BR',
  'P',
  'DIV',
  CARD_GAP_TAG,
]);

export type UnorderedListStyle = 'disc' | 'dash';

export type EditorFormatState = {
  bold: boolean;
  italic: boolean;
  underline: boolean;
  disc: boolean;
  dash: boolean;
  ol: boolean;
};

const EMPTY_FORMAT_STATE: EditorFormatState = {
  bold: false,
  italic: false,
  underline: false,
  disc: false,
  dash: false,
  ol: false,
};

function styleLooksBold(style: string): boolean {
  return /font-weight:\s*(bold|[6-9]00)/i.test(style);
}

function styleLooksItalic(style: string): boolean {
  return /font-style:\s*italic/i.test(style);
}

function styleLooksUnderline(style: string): boolean {
  return /text-decoration(?:-line)?:\s*[^;]*underline/i.test(style);
}

function wrapWithTags(node: Node, tags: string[]): Node {
  let current = node;
  for (const tag of tags) {
    const next = document.createElement(tag);
    if (current.parentNode) {
      current.parentNode.insertBefore(next, current);
      next.appendChild(current);
    } else {
      next.appendChild(current);
    }
    current = next;
  }
  return current;
}

function unwrapToParent(node: Element) {
  const parent = node.parentNode;
  if (!parent) {
    node.remove();
    return;
  }
  while (node.firstChild) {
    parent.insertBefore(node.firstChild, node);
  }
  parent.removeChild(node);
}

function normalizeTag(tag: string): string {
  if (tag === 'STRONG') return 'B';
  if (tag === 'EM') return 'I';
  return tag;
}

// Each card asks for its post's HTML again on every render, and through
// several helpers, so the answers are kept: one parse per text, not about
// seven per render.
const SANITIZED_KEEP = 300;
const sanitized = new Map<string, string>();

export function sanitizePostRichText(html: string): string {
  const source = String(html || '');
  if (!source) return '';
  const known = sanitized.get(source);
  if (known !== undefined) return known;
  const clean = sanitizeUncached(source);
  if (sanitized.size >= SANITIZED_KEEP) {
    const oldest = sanitized.keys().next().value;
    if (oldest !== undefined) sanitized.delete(oldest);
  }
  sanitized.set(source, clean);
  return clean;
}

function sanitizeUncached(source: string): string {
  const holder = document.createElement('div');
  holder.innerHTML = source;

  const walk = (node: Node) => {
    if (node.nodeType !== Node.ELEMENT_NODE) return;
    const el = node as Element;
    const children = Array.from(el.childNodes);
    children.forEach(walk);

    const tag = el.tagName;
    if (tag === 'SCRIPT' || tag === 'STYLE' || tag === 'IFRAME') {
      el.remove();
      return;
    }

    if (/^H[1-6]$/.test(tag)) {
      const bold = document.createElement('b');
      while (el.firstChild) bold.appendChild(el.firstChild);
      el.replaceWith(bold);
      return;
    }

    if (tag === 'A') {
      const href = (el.getAttribute('href') || '').trim();
      const label = (el.textContent || '').trim();
      const safe =
        href &&
        !/^javascript:/i.test(href) &&
        /^(https?:\/\/|qortal:\/\/|mailto:)/i.test(href);
      if (safe && label && label !== href) {
        el.replaceWith(document.createTextNode(`${label} ${href}`));
      } else if (safe) {
        el.replaceWith(document.createTextNode(href));
      } else {
        unwrapToParent(el);
      }
      return;
    }

    if (tag === 'SPAN' || tag === 'FONT') {
      const style = el.getAttribute('style') || '';
      const wrappers: string[] = [];
      if (styleLooksBold(style)) wrappers.push('b');
      if (styleLooksItalic(style)) wrappers.push('i');
      if (styleLooksUnderline(style)) wrappers.push('u');
      if (wrappers.length) {
        const frag = document.createDocumentFragment();
        while (el.firstChild) frag.appendChild(el.firstChild);
        const wrapped = wrapWithTags(frag, wrappers);
        el.replaceWith(wrapped);
        return;
      }
      unwrapToParent(el);
      return;
    }

    if (!ALLOWED_TAGS.has(tag)) {
      unwrapToParent(el);
      return;
    }

    const next = document.createElement(normalizeTag(tag).toLowerCase());
    if (tag === 'UL') {
      const list = el.getAttribute('data-list');
      next.setAttribute('data-list', list === 'dash' ? 'dash' : 'disc');
    }
    if (tag === 'OL') {
      const start = orderedListStart(el);
      if (start !== 1) next.setAttribute('start', String(start));
    }
    while (el.firstChild) {
      next.appendChild(el.firstChild);
    }
    el.replaceWith(next);
  };

  Array.from(holder.childNodes).forEach(walk);
  return holder.innerHTML
    .replace(/<div><br><\/div>/gi, '<br>')
    .replace(/(<br\s*\/?>\s*)+$/i, '')
    .trim();
}

export function hasRichFormatting(html: string): boolean {
  const clean = sanitizePostRichText(html);
  return /<(b|i|u|ul|ol|li|strong|em)\b/i.test(clean);
}

/**
 * The number an ordered list counts from. Pasted lists split by blank lines
 * become one list per item, so each must keep its own first number.
 */
export function orderedListStart(el: Element): number {
  const raw = (el.getAttribute('start') || '').trim();
  if (!/^\d+$/.test(raw)) return 1;
  const value = Number(raw);
  return value <= 1_000_000 ? value : 1;
}

function listPrefix(el: Element, index: number): string {
  if (el.tagName === 'OL') return `${orderedListStart(el) + index}. `;
  return el.getAttribute('data-list') === 'dash' ? '– ' : '• ';
}

export function richTextToPlainText(html: string): string {
  const holder = document.createElement('div');
  holder.innerHTML = sanitizePostRichText(html);

  const parts: string[] = [];

  const walk = (node: Node) => {
    if (node.nodeType === Node.TEXT_NODE) {
      parts.push(node.textContent || '');
      return;
    }
    if (node.nodeType !== Node.ELEMENT_NODE) return;
    const el = node as Element;
    if (el.tagName === 'BR') {
      parts.push('\n');
      return;
    }
    if (el.tagName === 'LI') {
      const parent = el.parentElement;
      const index = parent
        ? Array.from(parent.children).filter((child) => child.tagName === 'LI').indexOf(el)
        : 0;
      if (parts.join('').length && !parts.join('').endsWith('\n')) parts.push('\n');
      parts.push(parent ? listPrefix(parent, index) : '• ');
      Array.from(el.childNodes).forEach(walk);
      return;
    }
    if (el.tagName === 'P' || el.tagName === 'DIV') {
      if (parts.join('').length && !parts.join('').endsWith('\n')) parts.push('\n');
    }
    Array.from(el.childNodes).forEach(walk);
    if ((el.tagName === 'P' || el.tagName === 'DIV' || el.tagName === 'UL' || el.tagName === 'OL') &&
      parts.join('').length &&
      !parts.join('').endsWith('\n')
    ) {
      parts.push('\n');
    }
  };

  Array.from(holder.childNodes).forEach(walk);
  return parts.join('').replace(/\n+$/g, '').replace(/\n{3,}/g, '\n\n');
}

const INLINE_FORMAT_TAGS = new Set(['B', 'STRONG', 'I', 'EM', 'U']);

function listItemFromNode(node: Node | null, root?: HTMLElement | null): HTMLLIElement | null {
  if (!node) return null;
  const el =
    node.nodeType === Node.ELEMENT_NODE
      ? (node as Element)
      : node.parentElement;
  const item = el?.closest('li');
  if (!item || (root && !root.contains(item))) return null;
  return item as HTMLLIElement;
}

export function selectionIsInListItem(root?: HTMLElement | null): boolean {
  return Boolean(
    listItemFromNode(window.getSelection()?.anchorNode ?? null, root)
  );
}

export function isEmptyListItem(li: Element): boolean {
  return !li.textContent?.replace(/\u200B/g, '').trim();
}

function isCaretAtStartOf(el: Element, range: Range): boolean {
  if (!range.collapsed) return false;
  const before = document.createRange();
  try {
    before.selectNodeContents(el);
    before.setEnd(range.startContainer, range.startOffset);
  } catch {
    return false;
  }
  return !before.toString();
}

export function caretIsAtStartOfListItem(root?: HTMLElement | null): boolean {
  const selection = window.getSelection();
  if (!selection?.rangeCount) return false;
  const range = selection.getRangeAt(0);
  const li = listItemFromNode(range.startContainer, root);
  return Boolean(li && isCaretAtStartOf(li, range));
}

export function splitOutOfInlineFormats(root: HTMLElement): boolean {
  const selection = window.getSelection();
  if (!selection?.rangeCount) return false;
  if (!root.contains(selection.getRangeAt(0).commonAncestorContainer)) {
    return false;
  }

  for (let step = 0; step < 8; step += 1) {
    const range = selection.getRangeAt(0);
    let node: Node | null = range.startContainer;
    let offset = range.startOffset;

    if (node.nodeType === Node.TEXT_NODE) {
      const parent = node.parentElement;
      if (!parent || parent === root || !INLINE_FORMAT_TAGS.has(parent.tagName)) {
        break;
      }

      const text = node as Text;
      if (offset === 0) {
        const next = document.createRange();
        next.setStartBefore(parent);
        next.collapse(true);
        selection.removeAllRanges();
        selection.addRange(next);
        continue;
      }

      if (offset < text.data.length) {
        text.splitText(offset);
      }

      const after = document.createElement(parent.tagName.toLowerCase());
      let sibling = text.nextSibling;
      while (sibling) {
        const nextSibling = sibling.nextSibling;
        after.appendChild(sibling);
        sibling = nextSibling;
      }
      if (after.childNodes.length) {
        parent.parentNode?.insertBefore(after, parent.nextSibling);
      }

      const next = document.createRange();
      next.setStartAfter(parent);
      next.collapse(true);
      selection.removeAllRanges();
      selection.addRange(next);
      continue;
    }

    const el =
      node.nodeType === Node.ELEMENT_NODE
        ? (node as Element)
        : node.parentElement;
    if (!el || el === root || !INLINE_FORMAT_TAGS.has(el.tagName)) {
      break;
    }

    const next = document.createRange();
    if (offset === 0) next.setStartBefore(el);
    else next.setStartAfter(el);
    next.collapse(true);
    selection.removeAllRanges();
    selection.addRange(next);
  }

  return true;
}

export function unwrapListItemAtCaret(root: HTMLElement): boolean {
  const selection = window.getSelection();
  if (!selection?.rangeCount) return false;
  const range = selection.getRangeAt(0);
  if (!range.collapsed) return false;

  const li = listItemFromNode(range.startContainer, root);
  if (!li || !isCaretAtStartOf(li, range)) return false;

  const list = li.parentElement;
  if (!list || (list.tagName !== 'UL' && list.tagName !== 'OL')) return false;

  const following: Element[] = [];
  let sibling = li.nextElementSibling;
  while (sibling) {
    if (sibling.tagName === 'LI') following.push(sibling);
    sibling = sibling.nextElementSibling;
  }

  const contents: Node[] = [];
  while (li.firstChild) {
    contents.push(li.removeChild(li.firstChild));
  }

  const splitList =
    following.length > 0 ? (list.cloneNode(false) as Element) : null;
  if (splitList) {
    splitList.removeAttribute('start');
    following.forEach((item) => splitList.appendChild(item));
    list.parentNode?.insertBefore(splitList, list.nextSibling);
  }

  const marker = document.createTextNode('');
  const insertBefore = splitList || list.nextSibling;
  if (contents.length === 0) {
    list.parentNode?.insertBefore(marker, insertBefore);
  } else {
    contents.forEach((node) => list.parentNode?.insertBefore(node, insertBefore));
  }

  li.remove();
  if (!list.querySelector('li')) list.remove();

  const next = document.createRange();
  if (contents[0]) next.setStartBefore(contents[0]);
  else next.setStart(marker, 0);
  next.collapse(true);
  selection.removeAllRanges();
  selection.addRange(next);
  return true;
}

export function insertNewListItem(root: HTMLElement): boolean {
  const selection = window.getSelection();
  if (!selection?.rangeCount) return false;
  const li = listItemFromNode(selection.anchorNode, root);
  if (!li) return false;

  if (isEmptyListItem(li)) {
    return unwrapListItemAtCaret(root);
  }

  splitOutOfInlineFormats(root);
  const range = selection.getRangeAt(0);
  const tail = document.createRange();
  tail.setStart(range.startContainer, range.startOffset);
  tail.setEnd(li, li.childNodes.length);
  const frag = tail.extractContents();

  const newItem = document.createElement('li');
  if (frag.textContent || frag.childNodes.length) {
    newItem.appendChild(frag);
  } else {
    newItem.appendChild(document.createElement('br'));
  }
  li.parentNode?.insertBefore(newItem, li.nextSibling);

  if (!li.textContent?.trim() && !li.querySelector('br')) {
    li.appendChild(document.createElement('br'));
  }

  const next = document.createRange();
  next.selectNodeContents(newItem);
  next.collapse(true);
  selection.removeAllRanges();
  selection.addRange(next);
  return true;
}

export function markNearestList(
  root: HTMLElement | null,
  style: UnorderedListStyle
) {
  const node = window.getSelection()?.anchorNode;
  if (!node) return;
  const el =
    node.nodeType === Node.ELEMENT_NODE
      ? (node as Element)
      : node.parentElement;
  const list = el?.closest('ul');
  if (!list || (root && !root.contains(list))) return;
  list.setAttribute('data-list', style);
}

export function editorHasRichFormatting(root: HTMLElement | null): boolean {
  if (!root) return false;
  return hasRichFormatting(root.innerHTML);
}

const HIDDEN_URL_RE = /https?:\/\/[^\s<>"']+|qortal:\/\/[^\s<>"']+/gi;

function isVisuallyEmptyRichNode(el: Element): boolean {
  if (el.querySelector('img, video, iframe, canvas')) return false;
  return !(el.textContent || '').replace(/\u00a0/g, ' ').trim();
}

/** Remove hidden embed URLs and the empty blocks they leave behind. */
export function stripHiddenUrlsFromRichText(
  html: string,
  shouldHideUrl: (url: string) => boolean
): string {
  const holder = document.createElement('div');
  holder.innerHTML = sanitizePostRichText(html);

  const walk = (node: Node) => {
    if (node.nodeType === Node.TEXT_NODE) {
      node.textContent = (node.textContent || '').replace(HIDDEN_URL_RE, (raw) =>
        shouldHideUrl(raw) ? '' : raw
      );
      return;
    }
    Array.from(node.childNodes).forEach(walk);
  };
  walk(holder);

  Array.from(holder.querySelectorAll('p, li')).forEach((el) => {
    if (isVisuallyEmptyRichNode(el)) el.remove();
  });
  Array.from(holder.querySelectorAll('ul, ol')).forEach((el) => {
    if (!el.querySelector('li')) el.remove();
  });
  // A removed link leaves its line breaks behind. Those at the ends and any
  // run longer than a blank line go; the author's breaks between lines stay.
  const isBreak = (node: Node) => node.nodeName === 'BR';
  const isBlankText = (node: Node) =>
    node.nodeType === Node.TEXT_NODE && !(node.textContent || '').trim();
  const trimEnd = (next: () => ChildNode | null) => {
    for (let node = next(); node; node = next()) {
      if (!isBreak(node) && !isBlankText(node)) return;
      node.remove();
    }
  };
  trimEnd(() => holder.firstChild);
  trimEnd(() => holder.lastChild);
  let breaks = 0;
  Array.from(holder.childNodes).forEach((node) => {
    if (isBlankText(node)) return;
    breaks = isBreak(node) ? breaks + 1 : 0;
    if (breaks > 2) node.remove();
  });

  return holder.innerHTML.trim();
}

export function resolvePublishedRichText(html?: string | null): string | undefined {
  if (!html) return undefined;
  const clean = sanitizePostRichText(html);
  return hasRichFormatting(clean) ? clean : undefined;
}

export function readComposerPublishPayload(
  root: HTMLElement | null,
  fallbackText: string
): { text: string; richText?: string } {
  const richText = resolvePublishedRichText(root?.innerHTML);
  if (!richText) return { text: fallbackText };
  return { text: richTextToPlainText(richText), richText };
}

export function getEditorFormatState(
  root: HTMLElement | null
): EditorFormatState {
  if (!root) return EMPTY_FORMAT_STATE;
  const selection = window.getSelection();
  const anchor = selection?.anchorNode;
  if (!anchor || !root.contains(anchor)) return EMPTY_FORMAT_STATE;

  let bold = false;
  let italic = false;
  let underline = false;
  try {
    bold = document.queryCommandState('bold');
    italic = document.queryCommandState('italic');
    underline = document.queryCommandState('underline');
  } catch {
    // queryCommandState is not available in every test environment.
  }

  const el =
    anchor.nodeType === Node.ELEMENT_NODE
      ? (anchor as Element)
      : anchor.parentElement;
  const list = el?.closest('ul, ol');
  const inEditor = Boolean(list && root.contains(list));
  return {
    bold,
    italic,
    underline,
    disc: Boolean(
      inEditor && list?.tagName === 'UL' && list.getAttribute('data-list') !== 'dash'
    ),
    dash: Boolean(
      inEditor && list?.tagName === 'UL' && list.getAttribute('data-list') === 'dash'
    ),
    ol: Boolean(inEditor && list?.tagName === 'OL'),
  };
}

export function removeTextFromEditor(root: HTMLElement, needle: string): boolean {
  if (!needle) return false;
  const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
  let node = walker.nextNode();
  while (node) {
    const text = node.textContent || '';
    const index = text.indexOf(needle);
    if (index !== -1) {
      node.textContent = text.slice(0, index) + text.slice(index + needle.length);
      return true;
    }
    node = walker.nextNode();
  }
  return false;
}

function previousTextNode(root: HTMLElement, from: Node): Text | null {
  const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
  const seen: Text[] = [];
  let node = walker.nextNode();
  while (node) {
    seen.push(node as Text);
    if (node === from) break;
    node = walker.nextNode();
  }
  for (let i = seen.length - 1; i >= 0; i -= 1) {
    if (seen[i] !== from) return seen[i];
  }
  return null;
}

function closestBlock(node: Node | null): Element | null {
  const el =
    node?.nodeType === Node.ELEMENT_NODE
      ? (node as Element)
      : node?.parentElement || null;
  return el?.closest('li, p, div, ul, ol, h1, h2, h3, h4, h5, h6') || null;
}

/**
 * Swap the "@query" before the caret for the chosen name. `asText` writes
 * something else in its place instead, such as the link of a picked Q-App.
 */
export function replaceMentionQueryAtCursor(
  root: HTMLElement,
  mentionName: string,
  asText?: string,
  /** The picked app's title, shown on its piece. */
  title?: string
): boolean {
  const selection = window.getSelection();
  if (!selection?.rangeCount) return false;
  const range = selection.getRangeAt(0);
  if (!root.contains(range.commonAncestorContainer)) return false;

  let node: Node | null = range.startContainer;
  let offset = range.startOffset;
  if (node.nodeType === Node.ELEMENT_NODE) {
    const el = node as Element;
    if (offset > 0 && el.childNodes[offset - 1]) {
      node = el.childNodes[offset - 1];
      offset = node.textContent?.length || 0;
    } else if (el.childNodes[offset]) {
      node = el.childNodes[offset];
      offset = 0;
    } else {
      node = previousTextNode(root, el);
      offset = node?.textContent?.length || 0;
    }
  }
  if (node && node.nodeType !== Node.TEXT_NODE) {
    node = previousTextNode(root, node);
    offset = node?.textContent?.length || 0;
  }
  if (!node || node.nodeType !== Node.TEXT_NODE) return false;

  const block = closestBlock(node);
  let atNode: Text | null = null;
  let atOffset = -1;
  let cursor: Text = node as Text;
  let searchOffset = Math.min(offset, cursor.textContent?.length || 0);

  while (cursor && closestBlock(cursor) === block) {
    const text = cursor.textContent || '';
    const at = text.lastIndexOf('@', searchOffset - 1);
    if (at !== -1) {
      const query = text.slice(
        at + 1,
        cursor === node ? searchOffset : text.length
      );
      if (query.includes('@') || /\s{2,}/.test(query) || query.includes('\n')) {
        return false;
      }
      atNode = cursor;
      atOffset = at;
      break;
    }
    const prev = previousTextNode(root, cursor);
    if (!prev) break;
    cursor = prev;
    searchOffset = prev.textContent?.length || 0;
  }

  if (!atNode || atOffset < 0) return false;

  const formattedMention =
    asText ??
    (mentionName.includes(' ') ? `@{${mentionName}}` : `@${mentionName}`);
  const replaceRange = document.createRange();
  replaceRange.setStart(atNode, atOffset);
  replaceRange.setEnd(node, Math.min(offset, node.textContent?.length || 0));
  // "@" put in front of a word already written: the pick takes its place.
  const tail = mentionTailAfterCaret(root, range);
  const caret = getPlainTextOffset(root, range);
  const tailEnd = tail ? plainTextPoint(root, caret + tail - 1, 'after') : null;
  if (tailEnd) replaceRange.setEnd(tailEnd.node, tailEnd.offset);
  replaceRange.deleteContents();
  const mention = createComposerChip(formattedMention, {
    app: asText !== undefined,
    title,
  });
  replaceRange.insertNode(mention);
  const after = document.createRange();
  // A space already after the word does; a second one would show.
  const next = mention.nextSibling;
  if (
    next?.nodeType === Node.TEXT_NODE &&
    /^[ \u00a0]/.test(next.textContent || '')
  ) {
    after.setStart(next, 1);
  } else {
    const space = document.createTextNode(' ');
    mention.after(space);
    after.setStart(space, space.textContent?.length || 0);
  }
  after.collapse(true);
  selection.removeAllRanges();
  selection.addRange(after);
  return true;
}

/** Whether the plain-text character at `index` is part of a locked piece. */
function inLockedPiece(root: HTMLElement, index: number): boolean {
  const parent = parentElementAtPlainOffset(root, index);
  return Boolean(
    parent?.closest('.mention, .app-mention, [contenteditable="false"]')
  );
}

/**
 * The field's plain text before and after the caret. The whole text drops
 * its last line breaks, so the caret on a new last line isn't read as still
 * in the word before them.
 */
function plainTextAroundCaret(
  root: HTMLElement,
  range: Range
): { before: string; after: string } {
  const before = plainTextBeforeRange(root, range);
  const all = elementToPlainText(root);
  return {
    before,
    after: all.startsWith(before) ? all.slice(before.length) : '',
  };
}

/**
 * How many characters after the caret belong to the "@name" before it:
 * the rest of a word "@" was put in front of. Never a locked piece.
 */
function mentionTailAfterCaret(root: HTMLElement, range: Range): number {
  const { before, after } = plainTextAroundCaret(root, range);
  const query = extractMentionQuery(before);
  if (query === null) return 0;
  const word = mentionWordAfterCaret(query, after);
  for (let i = 0; i < word.length; i += 1) {
    if (inLockedPiece(root, before.length + i)) return i;
  }
  return word.length;
}

/** A chosen @name is a finished chip. Text after it is not another name search. */
export function mentionQueryAtCaret(root: HTMLElement): string | null {
  const selection = window.getSelection();
  const range = selection?.rangeCount ? selection.getRangeAt(0) : null;
  const caretInEditor = Boolean(range && root.contains(range.startContainer));
  const before = caretInEditor
    ? plainTextBeforeRange(root, range as Range)
    : elementToPlainText(root);
  const query = extractMentionQuery(before);
  if (query === null) return null;

  const atIndex = before.length - query.length - 1;
  if (atIndex >= 0) {
    const parent = parentElementAtPlainOffset(root, atIndex);
    if (parent?.closest('.mention')) return null;
  }
  if (!caretInEditor) return query;
  const tail = mentionTailAfterCaret(root, range as Range);
  if (!tail) return query;
  return (
    query + plainTextAroundCaret(root, range as Range).after.slice(0, tail)
  );
}

/**
 * The #tag the caret is in, without its "#": one being typed, or a "#" put
 * in front of a word already written. Null when the caret isn't in one.
 */
export function hashtagQueryAtCaret(root: HTMLElement): string | null {
  const selection = window.getSelection();
  const range = selection?.rangeCount ? selection.getRangeAt(0) : null;
  if (!range?.collapsed || !root.contains(range.startContainer)) return null;
  const { before, after } = plainTextAroundCaret(root, range);
  const tag = hashtagAtCaret(before + after, before.length);
  if (!tag || inLockedPiece(root, tag.start)) return null;
  return tag.query;
}

/**
 * Swap the #tag at the caret, all of it, for `tag` (with its "#"), then a
 * space, and put the caret after that space.
 */
export function replaceHashtagAtCaret(root: HTMLElement, tag: string): boolean {
  const selection = window.getSelection();
  const range = selection?.rangeCount ? selection.getRangeAt(0) : null;
  if (!range || !root.contains(range.startContainer)) return false;
  const { before, after } = plainTextAroundCaret(root, range);
  const text = before + after;
  const found = hashtagAtCaret(text, before.length);
  if (!found || inLockedPiece(root, found.start)) return false;
  const start = plainTextPoint(root, found.start, 'before');
  const end = plainTextPoint(root, found.end - 1, 'after');
  if (!start || !end) return false;

  const replace = document.createRange();
  replace.setStart(start.node, start.offset);
  replace.setEnd(end.node, end.offset);
  // A highlighted tag goes whole, so the new one isn't typed inside it.
  const startSpan = start.node.parentElement?.closest('.hashtag');
  if (
    startSpan &&
    root.contains(startSpan) &&
    start.offset === 0 &&
    startSpan.firstChild === start.node
  ) {
    replace.setStartBefore(startSpan);
  }
  const endSpan = end.node.parentElement?.closest('.hashtag');
  if (
    endSpan &&
    root.contains(endSpan) &&
    end.offset === (end.node.textContent?.length || 0) &&
    endSpan.lastChild === end.node
  ) {
    replace.setEndAfter(endSpan);
  }
  replace.deleteContents();
  const spaced = /^[ \u00a0]/.test(text.slice(found.end));
  const inserted = document.createTextNode(spaced ? tag : `${tag} `);
  replace.insertNode(inserted);
  // One text node with the words around it, so the tag is highlighted at
  // once, as one typed there would be.
  inserted.parentNode?.normalize();
  setPlainTextCaret(root, found.start + tag.length + 1);
  return true;
}

const COMPLETE_HASHTAG = /(?:^|[\s])(#\w+)(?=\s)/g;

function wrapHashtagsInTextNode(textNode: Text, caretLimit: number | null): boolean {
  if (textNode.parentElement?.closest('.hashtag, .mention')) return false;
  const value = textNode.textContent || '';
  const ranges: Array<{ start: number; end: number }> = [];
  COMPLETE_HASHTAG.lastIndex = 0;
  let match: RegExpExecArray | null;
  while ((match = COMPLETE_HASHTAG.exec(value))) {
    const token = match[1];
    const start = match.index + match[0].length - token.length;
    const end = start + token.length;
    if (caretLimit !== null && caretLimit > start && caretLimit < end) {
      continue;
    }
    ranges.push({ start, end });
  }
  if (!ranges.length) return false;

  let node = textNode;
  for (let i = ranges.length - 1; i >= 0; i -= 1) {
    const { start, end } = ranges[i];
    if (end > (node.textContent?.length || 0)) break;
    const tokenRange = document.createRange();
    tokenRange.setStart(node, start);
    tokenRange.setEnd(node, end);
    const span = document.createElement('span');
    span.className = 'hashtag';
    tokenRange.surroundContents(span);
    const previous = span.previousSibling;
    if (previous?.nodeType !== Node.TEXT_NODE) break;
    node = previous as Text;
  }
  return true;
}

function wrapActiveHashtagAtCaret(root: HTMLElement): boolean {
  const selection = window.getSelection();
  if (!selection?.rangeCount) return false;
  const range = selection.getRangeAt(0);
  if (!range.collapsed || !root.contains(range.startContainer)) return false;
  const node = range.startContainer;
  if (node.nodeType !== Node.TEXT_NODE) return false;
  if ((node as Text).parentElement?.closest('.hashtag, .mention')) return false;

  const text = node.textContent || '';
  const offset = range.startOffset;
  if (/\w/.test(text.charAt(offset))) return false;
  const before = text.slice(0, offset);
  const match = before.match(/(^|[\s])(#\w+)$/);
  if (!match) return false;

  const token = match[2];
  const start = before.length - token.length;
  const tokenRange = document.createRange();
  tokenRange.setStart(node, start);
  tokenRange.setEnd(node, offset);
  const span = document.createElement('span');
  span.className = 'hashtag';
  tokenRange.surroundContents(span);
  return true;
}

function settleHashtagSpans(root: HTMLElement): boolean {
  let changed = false;
  for (const span of [...root.querySelectorAll('span.hashtag')]) {
    const text = span.textContent || '';
    if (/^#\w+$/.test(text)) continue;
    const match = text.match(/^(#\w+)([\s\S]*)$/);
    const parent = span.parentNode;
    if (!match || !parent) {
      while (span.firstChild) parent?.insertBefore(span.firstChild, span);
      span.remove();
      changed = true;
      continue;
    }
    span.textContent = match[1];
    if (match[2]) span.after(document.createTextNode(match[2]));
    changed = true;
  }
  return changed;
}

/** Highlight #tags in the composer without rewriting the whole editor. */
export function highlightCompletedHashtags(root: HTMLElement): void {
  const selection = window.getSelection();
  const range = selection?.rangeCount ? selection.getRangeAt(0) : null;
  const caretInRoot = Boolean(range && root.contains(range.startContainer));
  const caret = caretInRoot ? getPlainTextOffset(root, range as Range) : null;
  const caretNode =
    caretInRoot && range?.startContainer.nodeType === Node.TEXT_NODE
      ? (range.startContainer as Text)
      : null;
  const caretOffset = caretNode ? range!.startOffset : null;

  let changed = false;
  if (wrapActiveHashtagAtCaret(root)) changed = true;

  const textNodes: Text[] = [];
  const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
  let current = walker.nextNode();
  while (current) {
    textNodes.push(current as Text);
    current = walker.nextNode();
  }

  for (const textNode of textNodes) {
    const limit = textNode === caretNode ? caretOffset : null;
    if (wrapHashtagsInTextNode(textNode, limit)) changed = true;
  }
  if (settleHashtagSpans(root)) changed = true;

  if (changed && caret !== null) {
    setPlainTextCaret(root, caret);
  }
}
