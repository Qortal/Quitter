import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  beginPage,
  forgetPagePlace,
  markOpenedCard,
  pageKeepsItsPlace,
  restorePagePlace,
  savePagePlace,
} from '../../utils/pagePlaces';

const HOME = { pathname: '/' };

describe('page places', () => {
  let root: HTMLDivElement;

  /** A card `at` pixels down the page, as #root scrolls it. */
  function card(id: string, at: () => number, height = 200) {
    const node = document.createElement('div');
    node.setAttribute('data-feed-anchor', id);
    node.getBoundingClientRect = () => {
      const top = at() - root.scrollTop;
      return { top, height, bottom: top + height } as DOMRect;
    };
    root.appendChild(node);
    return node;
  }

  beforeEach(() => {
    vi.useFakeTimers();
    forgetPagePlace();
    root = document.createElement('div');
    root.id = 'root';
    document.body.appendChild(root);
    vi.spyOn(window, 'scrollTo').mockImplementation(() => {});
    window.innerHeight = 800;
  });

  afterEach(() => {
    forgetPagePlace();
    root.remove();
    vi.restoreAllMocks();
    vi.useRealTimers();
  });

  it('keeps the same card at the same height while posts above it load', () => {
    let above = 0;
    card('first', () => 0);
    const opened = card('opened', () => 3000 + above);
    root.scrollTop = 2700;
    markOpenedCard('opened');
    savePagePlace(HOME);

    root.scrollTop = 0;
    beginPage(HOME, true);
    restorePagePlace(HOME);
    expect(root.scrollTop).toBe(2700);
    expect(opened).toHaveAttribute('data-feed-return', 'true');

    above = 450;
    vi.advanceTimersByTime(100);
    expect(root.scrollTop).toBe(3150);
  });

  it('waits for the cards of a page that is still loading', () => {
    const before = card('post', () => 1500);
    root.scrollTop = 1400;
    savePagePlace({ pathname: '/user/ann' });
    before.remove();

    beginPage({ pathname: '/user/ann' }, true);
    restorePagePlace({ pathname: '/user/ann' });
    vi.advanceTimersByTime(2000);
    card('post', () => 1700);
    vi.advanceTimersByTime(100);
    expect(root.scrollTop).toBe(1600);
  });

  it('lets go as soon as the reader moves', () => {
    let at = 3000;
    card('post', () => at);
    root.scrollTop = 2700;
    savePagePlace(HOME);
    beginPage(HOME, true);
    restorePagePlace(HOME);
    expect(pageKeepsItsPlace()).toBe(true);

    window.dispatchEvent(new Event('wheel'));
    expect(pageKeepsItsPlace()).toBe(false);
    at = 5000;
    vi.advanceTimersByTime(200);
    expect(root.scrollTop).toBe(2700);
  });

  it('opens a new page, and a page never seen, at the top', () => {
    root.scrollTop = 2700;
    savePagePlace(HOME);
    beginPage(HOME, false);
    restorePagePlace(HOME);
    expect(root.scrollTop).toBe(0);

    root.scrollTop = 500;
    beginPage({ pathname: '/user/bob' }, true);
    restorePagePlace({ pathname: '/user/bob' });
    expect(root.scrollTop).toBe(0);
  });

  it('keeps two hashtags apart', () => {
    const tag = (q: string) => ({ pathname: '/search/hashtags', search: q });
    root.scrollTop = 700;
    savePagePlace(tag('?q=a'));
    root.scrollTop = 100;
    savePagePlace(tag('?q=b'));
    beginPage(tag('?q=a'), true);
    restorePagePlace(tag('?q=a'));
    expect(root.scrollTop).toBe(700);
  });
});
