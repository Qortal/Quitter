const BLOCK_TAGS = new Set([
  'ADDRESS',
  'ARTICLE',
  'ASIDE',
  'BLOCKQUOTE',
  'DIV',
  'FOOTER',
  'H1',
  'H2',
  'H3',
  'H4',
  'H5',
  'H6',
  'HEADER',
  'LI',
  'MAIN',
  'OL',
  'P',
  'PRE',
  'SECTION',
  'UL',
]);

function isBlockElement(node: Node): node is Element {
  return node.nodeType === Node.ELEMENT_NODE && BLOCK_TAGS.has((node as Element).tagName);
}

function isEmptyBreakBlock(el: Element): boolean {
  const children = Array.from(el.childNodes).filter((child) => {
    if (child.nodeType !== Node.TEXT_NODE) return true;
    return Boolean(child.textContent);
  });
  return (
    children.length === 0 ||
    (children.length === 1 && children[0].nodeName === 'BR')
  );
}

function pushParagraphBreak(parts: string[]) {
  const soFar = parts.join('');
  if (!soFar) return;
  if (soFar.endsWith('\n\n')) return;
  parts.push(soFar.endsWith('\n') ? '\n' : '\n\n');
}

type PlainOffsetLocate = {
  offset: number;
  parent: Element | null;
  textNode: Text | null;
  textOffset: number;
};

function rememberPlainOffset(
  parts: string[],
  value: string,
  node: Node | null,
  locate?: PlainOffsetLocate
) {
  if (!locate || locate.textNode || locate.parent) return;
  const start = parts.join('').length;
  if (locate.offset < start || locate.offset >= start + value.length) return;
  if (node?.nodeType === Node.TEXT_NODE) {
    locate.textNode = node as Text;
    locate.textOffset = locate.offset - start;
    locate.parent = (node as Text).parentElement;
    return;
  }
  if (node?.nodeType === Node.ELEMENT_NODE) {
    locate.parent = node as Element;
  }
}

function walkToPlainText(
  node: Node,
  isRoot: boolean,
  parts: string[],
  stop?: { node: Node; offset: number; done: boolean },
  locate?: PlainOffsetLocate
) {
  if (stop?.done) return;

  if (stop && node === stop.node && node.nodeType === Node.TEXT_NODE) {
    const value = (node.textContent ?? '').slice(0, stop.offset);
    rememberPlainOffset(parts, value, node, locate);
    parts.push(value);
    stop.done = true;
    return;
  }

  if (node.nodeType === Node.TEXT_NODE) {
    const value = node.textContent ?? '';
    rememberPlainOffset(parts, value, node, locate);
    parts.push(value);
    return;
  }

  if (node.nodeType !== Node.ELEMENT_NODE) return;
  const el = node as Element;

  if (el.tagName === 'BR') {
    rememberPlainOffset(parts, '\n', el, locate);
    parts.push('\n');
    return;
  }

  if (!isRoot && isBlockElement(el) && !isEmptyBreakBlock(el)) {
    pushParagraphBreak(parts);
  }

  const children = Array.from(el.childNodes);
  if (stop && node === stop.node) {
    for (let i = 0; i < children.length; i++) {
      if (i === stop.offset) {
        stop.done = true;
        return;
      }
      walkToPlainText(children[i], false, parts, stop, locate);
      if (stop.done) return;
    }
    stop.done = true;
    return;
  }

  for (const child of children) {
    walkToPlainText(child, false, parts, stop, locate);
    if (stop?.done) return;
  }
}

export function elementToPlainText(root: HTMLElement): string {
  const parts: string[] = [];
  walkToPlainText(root, true, parts);
  return parts.join('').replace(/\n+$/g, '');
}

export function htmlToPlainText(html: string): string {
  const holder = document.createElement('div');
  holder.innerHTML = html;
  return elementToPlainText(holder);
}

export function getPlainTextOffset(root: HTMLElement, range: Range): number {
  const parts: string[] = [];
  const stop = {
    node: range.startContainer,
    offset: range.startOffset,
    done: false,
  };
  walkToPlainText(root, true, parts, stop);
  return parts.join('').length;
}

export function plainTextBeforeRange(root: HTMLElement, range: Range): string {
  const parts: string[] = [];
  const stop = {
    node: range.startContainer,
    offset: range.startOffset,
    done: false,
  };
  walkToPlainText(root, true, parts, stop);
  return parts.join('');
}

export function parentElementAtPlainOffset(
  root: HTMLElement,
  offset: number
): Element | null {
  const locate: PlainOffsetLocate = {
    offset,
    parent: null,
    textNode: null,
    textOffset: 0,
  };
  walkToPlainText(root, true, [], undefined, locate);
  return locate.parent;
}

/**
 * Where the plain-text character at `index` sits in the DOM: the point just
 * before it, or just after it. Null when it is a line break, not text.
 */
export function plainTextPoint(
  root: HTMLElement,
  index: number,
  side: 'before' | 'after'
): { node: Text; offset: number } | null {
  const locate: PlainOffsetLocate = {
    offset: index,
    parent: null,
    textNode: null,
    textOffset: 0,
  };
  walkToPlainText(root, true, [], undefined, locate);
  if (!locate.textNode) return null;
  return {
    node: locate.textNode,
    offset: locate.textOffset + (side === 'after' ? 1 : 0),
  };
}

/** The locked piece (contenteditable=false) `node` sits in, inside `root`. */
export function lockedPieceOf(node: Node, root: HTMLElement): Element | null {
  const el =
    node.nodeType === Node.ELEMENT_NODE
      ? (node as Element)
      : node.parentElement;
  const locked = el?.closest('[contenteditable="false"]') || null;
  return locked && root.contains(locked) && locked !== root ? locked : null;
}

export function setPlainTextCaret(root: HTMLElement, position: number): void {
  const selection = window.getSelection();
  if (!selection) return;

  const locate: PlainOffsetLocate = {
    offset: position,
    parent: null,
    textNode: null,
    textOffset: 0,
  };
  walkToPlainText(root, true, [], undefined, locate);

  const range = document.createRange();
  const locked = locate.textNode ? lockedPieceOf(locate.textNode, root) : null;
  if (locked && locate.textNode) {
    // Never inside a locked @name or app piece: before it, or after it.
    if (locate.textOffset === 0) range.setStartBefore(locked);
    else range.setStartAfter(locked);
    range.collapse(true);
  } else if (locate.textNode) {
    range.setStart(
      locate.textNode,
      Math.min(locate.textOffset, locate.textNode.textContent?.length || 0)
    );
    range.collapse(true);
  } else {
    range.selectNodeContents(root);
    range.collapse(false);
  }
  selection.removeAllRanges();
  selection.addRange(range);
}

/** The character immediately before the caret, treating a <br> as a newline. */
export function charBeforeCaret(): string {
  const selection = window.getSelection();
  if (!selection?.rangeCount) return '';
  const range = selection.getRangeAt(0);
  if (!range.collapsed) return '';

  const node = range.startContainer;
  const offset = range.startOffset;
  if (node.nodeType === Node.TEXT_NODE) {
    const text = node.textContent || '';
    if (offset > 0) return text.charAt(offset - 1);
    let previous = node.previousSibling;
    while (previous) {
      if (previous.nodeType === Node.TEXT_NODE && previous.textContent) {
        return previous.textContent.charAt(previous.textContent.length - 1);
      }
      if (previous.nodeName === 'BR') return '\n';
      previous = previous.previousSibling;
    }
    return '';
  }

  if (node.nodeType === Node.ELEMENT_NODE && offset > 0) {
    const previous = node.childNodes[offset - 1];
    if (!previous) return '';
    if (previous.nodeName === 'BR') return '\n';
    if (previous.nodeType === Node.TEXT_NODE && previous.textContent) {
      return previous.textContent.charAt(previous.textContent.length - 1);
    }
  }
  return '';
}

export function insertPlainTextAtCursor(value: string): boolean {
  const selection = window.getSelection();
  if (!selection?.rangeCount) return false;

  const range = selection.getRangeAt(0);

  // Chrome/WebView turn execCommand('\\n') into extra <div> blocks.
  // Insert newline gaps as a real text node so pre-wrap can show them.
  if (!value.includes('\n')) {
    const beforeLength = range.startContainer.textContent?.length ?? 0;
    try {
      if (document.execCommand('insertText', false, value)) {
        const afterLength = range.startContainer.textContent?.length ?? 0;
        if (afterLength > beforeLength) {
          return true;
        }
      }
    } catch {
      // Fall through to a manual insert.
    }
  }

  const liveRange = selection.rangeCount ? selection.getRangeAt(0) : range;
  liveRange.deleteContents();
  const textNode = document.createTextNode(value);
  liveRange.insertNode(textNode);
  liveRange.setStartAfter(textNode);
  liveRange.collapse(true);
  selection.removeAllRanges();
  selection.addRange(liveRange);
  return true;
}
