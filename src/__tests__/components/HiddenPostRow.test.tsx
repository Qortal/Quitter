import { describe, it, expect, vi, afterEach } from 'vitest';
import { render } from '@testing-library/react';
import {
  HIDDEN_ROW_ATTR,
  HiddenPostRow,
  markHiddenPostRow,
  POST_CARD_ATTR,
} from '../../components/HiddenPostRow';
import { HIDDEN_POST_MARKER } from '../../utils/contentFilters';

function styleFor(element: Element): CSSStyleDeclaration {
  if (element.id === 'list' || element.id === 'bookmarks') {
    return {
      display: 'flex',
      flexDirection: 'column',
      gap: '20px',
      rowGap: '20px',
    } as CSSStyleDeclaration;
  }
  return {
    display: 'block',
    flexDirection: 'row',
    gap: 'normal',
    rowGap: 'normal',
  } as CSSStyleDeclaration;
}

describe('markHiddenPostRow', () => {
  afterEach(() => {
    document.body.replaceChildren();
    vi.restoreAllMocks();
  });

  it('marks the gapped feed row when the marker is nested inside it', () => {
    vi.spyOn(window, 'getComputedStyle').mockImplementation(styleFor);
    const list = document.createElement('div');
    list.id = 'list';
    const row = document.createElement('div');
    row.id = 'row';
    const inner = document.createElement('div');
    const marker = document.createElement('span');
    list.append(row);
    row.append(inner);
    inner.append(marker);
    document.body.append(list);

    markHiddenPostRow(marker);

    expect(row.getAttribute(HIDDEN_ROW_ATTR)).toBe('');
    expect(inner.hasAttribute(HIDDEN_ROW_ATTR)).toBe(false);
    expect(list.hasAttribute(HIDDEN_ROW_ATTR)).toBe(false);
  });

  it('leaves a thread row in place when a visible reply is still inside it', () => {
    vi.spyOn(window, 'getComputedStyle').mockImplementation(styleFor);
    const connector = document.createElement('div');
    connector.dataset.testid = 'thread-connector-1';
    const card = document.createElement('div');
    card.setAttribute(POST_CARD_ATTR, '');
    const marker = document.createElement('span');
    connector.append(marker, card);
    document.body.append(connector);

    markHiddenPostRow(marker);

    expect(connector.hasAttribute(HIDDEN_ROW_ATTR)).toBe(false);
  });

  it('removes the marker from the feed row after the hidden post unmounts', () => {
    vi.spyOn(window, 'getComputedStyle').mockImplementation(styleFor);
    const { unmount, container } = render(
      <div id="list">
        <div id="row">
          <div>
            <HiddenPostRow />
          </div>
        </div>
      </div>
    );

    const row = container.querySelector('#row');
    expect(row?.getAttribute(HIDDEN_ROW_ATTR)).toBe('');
    expect(container.querySelector(`[${HIDDEN_POST_MARKER}]`)).toBeTruthy();

    unmount();
    expect(row?.hasAttribute(HIDDEN_ROW_ATTR)).toBe(false);
  });
});
