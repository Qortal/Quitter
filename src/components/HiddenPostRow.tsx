import { useLayoutEffect, useRef } from 'react';
import { HIDDEN_POST_MARKER } from '../utils/contentFilters';

export const HIDDEN_ROW_ATTR = 'data-torq-hidden-row';
export const POST_CARD_ATTR = 'data-torq-post-card';

function hasRowGap(style: CSSStyleDeclaration) {
  const gap =
    style.rowGap && style.rowGap !== 'normal' ? style.rowGap : style.gap;
  return Boolean(gap && gap !== '0px' && gap !== 'normal');
}

function isColumnLayout(style: CSSStyleDeclaration) {
  if (style.display === 'grid' || style.display === 'inline-grid') return true;
  if (style.display !== 'flex' && style.display !== 'inline-flex') return false;
  return (
    style.flexDirection === 'column' || style.flexDirection === 'column-reverse'
  );
}

/**
 * qapp-core keeps every feed row in a column with a 20px gap. Hiding only the
 * marker, or an inner wrapper, leaves that gap between the posts that remain.
 * Mark the row that actually sits in the gapped column so it leaves the flow.
 */
export function markHiddenPostRow(marker: HTMLElement): HTMLElement[] {
  const marked: HTMLElement[] = [];
  const mark = (element: HTMLElement) => {
    if (element === document.body || element.id === 'root') return;
    element.setAttribute(HIDDEN_ROW_ATTR, '');
    marked.push(element);
  };
  const showsPost = (element: HTMLElement) =>
    Boolean(element.querySelector(`[${POST_CARD_ATTR}]`));

  let current: HTMLElement | null = marker.parentElement;
  while (current && current !== document.documentElement) {
    const parent = current.parentElement;
    if (!parent) break;
    const style = window.getComputedStyle(parent);
    if (isColumnLayout(style) && hasRowGap(style) && !showsPost(current)) {
      mark(current);
      return marked;
    }
    current = parent;
  }

  const connector = marker.closest('[data-testid^="thread-connector"]');
  if (connector instanceof HTMLElement && !showsPost(connector)) {
    mark(connector);
    return marked;
  }

  const reply = marker.closest('[data-reply-id]');
  if (reply instanceof HTMLElement && !showsPost(reply)) {
    mark(reply);
  }
  return marked;
}

export function HiddenPostRow() {
  const ref = useRef<HTMLSpanElement>(null);

  useLayoutEffect(() => {
    const node = ref.current;
    if (!node) return;
    const marked = markHiddenPostRow(node);
    return () => {
      marked.forEach((element) => element.removeAttribute(HIDDEN_ROW_ATTR));
    };
  }, []);

  return <span ref={ref} {...{ [HIDDEN_POST_MARKER]: '' }} hidden />;
}
