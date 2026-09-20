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

function walkToPlainText(
  node: Node,
  isRoot: boolean,
  parts: string[],
  stop?: { node: Node; offset: number; done: boolean }
) {
  if (stop?.done) return;

  if (stop && node === stop.node && node.nodeType === Node.TEXT_NODE) {
    parts.push((node.textContent ?? '').slice(0, stop.offset));
    stop.done = true;
    return;
  }

  if (node.nodeType === Node.TEXT_NODE) {
    parts.push(node.textContent ?? '');
    return;
  }

  if (node.nodeType !== Node.ELEMENT_NODE) return;
  const el = node as Element;

  if (el.tagName === 'BR') {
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
      walkToPlainText(children[i], false, parts, stop);
      if (stop.done) return;
    }
    stop.done = true;
    return;
  }

  for (const child of children) {
    walkToPlainText(child, false, parts, stop);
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
