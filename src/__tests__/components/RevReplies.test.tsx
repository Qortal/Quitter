import { describe, expect, it, vi } from 'vitest';
import {
  act,
  fireEvent,
  render,
  screen,
  waitFor,
} from '@testing-library/react';

vi.mock('qapp-core', () =>
  import('../../test/qappCoreMock').then((m) => m.qappCoreModuleMock())
);
vi.mock('../../components/QortalAvatar', () => ({
  QortalAvatar: () => null,
}));

import {
  RevRepliesSheet,
  type RevRepliesSheetProps,
} from '../../components/revs/RevReplies';
import type { RevReplyItem } from '../../hooks/useRevReplies';

type Point = [x: number, y: number];

const reply = (name: string, text: string, n: number): RevReplyItem => ({
  name,
  identifier: `reply-${n}`,
  revName: 'ann',
  revIdentifier: 'rev-1',
  text,
  createdAt: 1_700_000_000_000 + n,
});

/** One of yours still on its way to Hub. */
const sending = (text: string, n: number): RevReplyItem => ({
  ...reply('bob', text, n),
  identifier: `pending-${n}`,
  pending: true,
});

function renderSheet(props: Partial<RevRepliesSheetProps> = {}) {
  const onClosed = vi.fn();
  const onReact = vi.fn();
  const onRequestClose = vi.fn();
  const sheetWith = (more: Partial<RevRepliesSheetProps>) => (
    <RevRepliesSheet
      revName="ann"
      me="bob"
      tab="replies"
      onTabChange={() => undefined}
      replies={[reply('cat', 'Lovely!', 1), reply('dan', 'So good', 2)]}
      replyCount={2}
      loading={false}
      failed={false}
      onRetry={() => undefined}
      onSend={() => Promise.resolve()}
      onReact={onReact}
      onDelete={() => Promise.resolve()}
      likers={[]}
      likeCount={0}
      closing={false}
      onRequestClose={onRequestClose}
      onClosed={onClosed}
      onOpenProfile={() => undefined}
      {...props}
      {...more}
    />
  );
  const view = render(sheetWith({}));
  const sheet = screen.getByTestId('rev-replies-sheet');
  const list = screen.getByRole('tabpanel');
  /** Renders again with some props changed, as the viewer would. */
  const rerender = (more: Partial<RevRepliesSheetProps>) =>
    view.rerender(sheetWith(more));
  return { sheet, list, onClosed, onReact, onRequestClose, rerender };
}

/** The replies' words, top to bottom. */
const shownTexts = (list: HTMLElement) =>
  Array.from(list.querySelectorAll('p'), (text) => text.textContent);

/** Sets how far the list is scrolled, as the browser would. */
function scrollListTo(list: HTMLElement, top: number) {
  Object.defineProperty(list, 'scrollTop', { value: top, writable: true });
}

/** Gives the list a height to scroll through, as the browser would. */
function makeListTall(list: HTMLElement) {
  scrollListTo(list, 0);
  Object.defineProperty(list, 'scrollHeight', { value: 900 });
}

const fingers = (...points: Point[]) =>
  points.map(([clientX, clientY], identifier) => ({
    identifier,
    clientX,
    clientY,
  }));

function touchStart(target: Element, ...points: Point[]) {
  fireEvent.touchStart(target, { touches: fingers(...points) });
}

/** Moves the finger; false once the move was kept from scrolling the list. */
function touchMove(target: Element, point: Point) {
  return fireEvent.touchMove(target, { touches: fingers(point) });
}

function touchEnd(target: Element, point: Point) {
  fireEvent.touchEnd(target, { touches: [], changedTouches: fingers(point) });
}

/** Lets whatever a drag set off finish, such as sliding away. */
const settle = () =>
  act(() => new Promise<void>((resolve) => setTimeout(resolve, 0)));

/** A whole touch drag; whether any move was left to the browser to scroll. */
function touchDrag(target: Element, from: Point, to: Point) {
  touchStart(target, from);
  const middle: Point = [(from[0] + to[0]) / 2, (from[1] + to[1]) / 2];
  const scrolls = [touchMove(target, middle), touchMove(target, to)];
  touchEnd(target, to);
  return scrolls.every(Boolean);
}

describe('RevRepliesSheet order', () => {
  it('lists replies as a conversation: first on top, answers under what they answer', () => {
    const { list } = renderSheet({
      replies: [
        reply('eve', 'Wow', 9),
        reply('cat', 'Lovely!', 1),
        {
          ...reply('dan', 'So good', 2),
          replyTo: { name: 'eve', identifier: 'reply-9' },
        },
        {
          ...reply('ann', 'Thanks!', 3),
          replyTo: { name: 'cat', identifier: 'reply-1' },
        },
        sending('On its way', 5),
        { ...sending('🔥', 6), identifier: 'waiting-w1', waiting: 'w1' },
      ],
    });

    // dan answered eve before eve's reply's time, as clocks differ: answers
    // still sit under what they answer.
    expect(shownTexts(list)).toEqual([
      'Lovely!',
      'Thanks!',
      'On its way',
      '🔥',
      'Wow',
      'So good',
    ]);
    const thanks = list.querySelector('[data-reply-id="reply-3"]')!;
    expect(thanks).toHaveAttribute('data-depth', '1');
    expect(thanks).toHaveTextContent('Replying to cat');
    expect(list.querySelector('[data-reply-id="reply-1"]')).toHaveAttribute(
      'data-depth',
      '0'
    );
  });

  it('says whom a reply answered when that reply is gone', () => {
    const { list } = renderSheet({
      replies: [
        {
          ...reply('dan', 'Agreed', 2),
          replyTo: { name: 'cat', identifier: 'reply-deleted' },
        },
      ],
    });

    const row = list.querySelector('[data-reply-id="reply-2"]')!;
    expect(row).toHaveAttribute('data-depth', '0');
    expect(row).toHaveTextContent('Replying to cat');
  });

  it('rests at its top as the replies load', () => {
    const { list, rerender } = renderSheet({ replies: null, loading: true });
    makeListTall(list);

    rerender({
      replies: [reply('cat', 'Lovely!', 1), reply('dan', 'So good', 2)],
      loading: false,
    });

    expect(shownTexts(list)).toEqual(['Lovely!', 'So good']);
    expect(list.scrollTop).toBe(0);
  });

  it('scrolls to a reply you send, but stays put for others’', () => {
    const scrolled = vi.fn();
    const original = Element.prototype.scrollIntoView;
    Element.prototype.scrollIntoView = function (this: Element) {
      scrolled(this.getAttribute('data-reply-id'));
    };
    try {
      const replies = [reply('cat', 'Lovely!', 1), reply('dan', 'So good', 2)];
      const { list, rerender } = renderSheet({ replies });
      makeListTall(list);
      scrollListTo(list, 300);

      rerender({ replies: [...replies, reply('eve', 'Wow', 3)] });
      expect(list.scrollTop).toBe(300);
      expect(scrolled).not.toHaveBeenCalled();

      rerender({
        replies: [...replies, reply('eve', 'Wow', 3), sending('Me too', 4)],
      });
      expect(shownTexts(list).at(-1)).toBe('Me too');
      expect(scrolled).toHaveBeenCalledWith('pending-4');
    } finally {
      Element.prototype.scrollIntoView = original;
    }
  });

  it('answers a reply from its Reply button, and back to the Rev with ×', async () => {
    const onSend = vi.fn(() => Promise.resolve());
    renderSheet({ onSend });
    const input = screen.getByRole('textbox', { name: 'Reply' });

    fireEvent.click(screen.getByRole('button', { name: 'Reply to cat' }));
    expect(screen.getByTestId('rev-reply-aiming')).toHaveTextContent(
      'Replying to cat'
    );
    expect(input).toHaveAttribute('placeholder', 'Reply to cat…');
    expect(
      screen.getByText('Lovely!').closest('[data-reply-id]')
    ).toHaveAttribute('data-target', 'true');
    fireEvent.change(input, { target: { value: 'Same here' } });
    fireEvent.click(screen.getByRole('button', { name: 'Send reply' }));
    await waitFor(() =>
      expect(onSend).toHaveBeenCalledWith('Same here', {
        name: 'cat',
        identifier: 'reply-1',
      })
    );
    expect(screen.queryByTestId('rev-reply-aiming')).not.toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: 'Reply to dan' }));
    fireEvent.click(
      screen.getByRole('button', { name: 'Reply to the Rev instead' })
    );
    fireEvent.change(input, { target: { value: 'Nice Rev' } });
    fireEvent.click(screen.getByRole('button', { name: 'Send reply' }));
    await waitFor(() =>
      expect(onSend).toHaveBeenLastCalledWith('Nice Rev', undefined)
    );
  });

  it('shows a mention with spaces as @name and opens tags', () => {
    const onOpenProfile = vi.fn();
    const onOpenTag = vi.fn();
    renderSheet({
      replies: [reply('cat', 'Hi @{Simon James} see #qortal', 1)],
      onOpenProfile,
      onOpenTag,
    });

    // As in posts: the person's picture and name, not the braces.
    const mention = screen.getByRole('link', { name: '@Simon James' });
    expect(mention).toHaveAttribute('data-torq-mention', 'Simon James');
    expect(screen.queryByText(/@\{/)).toBeNull();
    fireEvent.click(mention);
    expect(onOpenProfile).toHaveBeenCalledWith('Simon James');
    fireEvent.click(screen.getByRole('button', { name: '#qortal' }));
    expect(onOpenTag).toHaveBeenCalledWith('qortal');
  });

  it('shows a Q-App or website picked after @ as its chip, opening it', () => {
    const onOpenLink = vi.fn();
    renderSheet({
      replies: [
        reply('cat', 'Try qortal://APP/Q-Tube and qortal://WEBSITE/Shop.', 1),
      ],
      onOpenLink,
    });

    const app = screen.getByRole('link', { name: /^Open Q-Tube/ });
    expect(app).toHaveAttribute('data-torq-inline-app', 'app');
    expect(screen.getByRole('link', { name: /^Open Shop/ })).toHaveAttribute(
      'data-torq-inline-app',
      'website'
    );
    expect(screen.queryByText(/qortal:\/\//)).toBeNull();
    fireEvent.click(app);
    expect(onOpenLink).toHaveBeenCalledWith('qortal://APP/Q-Tube');
  });

  it("scrolls to an alert's reply once it loads, and lights it", () => {
    const scrolled = vi.fn();
    const before = Element.prototype.scrollIntoView;
    Element.prototype.scrollIntoView = function (this: Element) {
      scrolled(this.getAttribute('data-reply-id'));
    };
    try {
      const { list, rerender } = renderSheet({
        replies: null,
        loading: true,
        showReply: 'reply-2',
      });
      expect(scrolled).not.toHaveBeenCalled();

      rerender({
        replies: [reply('cat', 'Lovely!', 1), reply('dan', 'So good', 2)],
        loading: false,
      });
      expect(scrolled).toHaveBeenCalledTimes(1);
      expect(scrolled).toHaveBeenCalledWith('reply-2');
      expect(
        list.querySelector('[data-shown="true"]')?.getAttribute('data-reply-id')
      ).toBe('reply-2');

      // Only once: new replies coming in don't pull the list back.
      rerender({
        replies: [
          reply('cat', 'Lovely!', 1),
          reply('dan', 'So good', 2),
          reply('eve', 'Wow', 3),
        ],
        loading: false,
      });
      expect(scrolled).toHaveBeenCalledTimes(1);
    } finally {
      Element.prototype.scrollIntoView = before;
    }
  });

  it('opens each tab at its top', () => {
    const { list, rerender } = renderSheet({
      likers: [{ userName: 'eve' } as RevRepliesSheetProps['likers'][number]],
      likeCount: 1,
    });

    scrollListTo(list, 200);
    rerender({ tab: 'likes' });
    expect(list.scrollTop).toBe(0);

    scrollListTo(list, 120);
    rerender({ tab: 'replies' });
    expect(list.scrollTop).toBe(0);
  });
});

describe('RevRepliesSheet dragging', () => {
  it('puts the sheet away when dragged down from the list at its top', async () => {
    const { sheet, onClosed } = renderSheet();
    const row = screen.getByText('Lovely!');

    touchStart(row, [100, 300]);
    expect(touchMove(row, [100, 330])).toBe(false);
    expect(sheet.style.transform).toBe('translateY(30px)');
    touchMove(row, [100, 460]);
    touchEnd(row, [100, 460]);

    await waitFor(() => expect(onClosed).toHaveBeenCalledTimes(1));
  });

  it('scrolls the list down first while it is not at its top', async () => {
    const { sheet, list, onClosed } = renderSheet();
    scrollListTo(list, 120);

    expect(touchDrag(screen.getByText('Lovely!'), [100, 300], [100, 460])).toBe(
      true
    );

    expect(sheet.style.transform).toBe('');
    await settle();
    expect(onClosed).not.toHaveBeenCalled();
  });

  it('carries on with the sheet once the list reaches its top mid-drag', async () => {
    const { sheet, list, onClosed } = renderSheet();
    const row = screen.getByText('So good');
    scrollListTo(list, 60);

    touchStart(row, [100, 200]);
    expect(touchMove(row, [100, 230])).toBe(true);
    scrollListTo(list, 0);
    touchMove(row, [100, 260]);
    touchMove(row, [100, 300]);
    expect(sheet.style.transform).toBe('translateY(40px)');
    touchMove(row, [100, 400]);
    touchEnd(row, [100, 400]);

    await waitFor(() => expect(onClosed).toHaveBeenCalledTimes(1));
  });

  it('hands the drag back to the list when pushed above where the sheet took over', async () => {
    const { sheet, list, onClosed } = renderSheet();
    const row = screen.getByText('So good');
    scrollListTo(list, 60);

    touchStart(row, [100, 200]);
    touchMove(row, [100, 230]);
    scrollListTo(list, 0);
    touchMove(row, [100, 260]);
    touchMove(row, [100, 290]);
    expect(sheet.style.transform).toBe('translateY(30px)');
    expect(touchMove(row, [100, 240])).toBe(true);
    expect(sheet.style.transform).toBe('');
    touchEnd(row, [100, 240]);

    await settle();
    expect(onClosed).not.toHaveBeenCalled();
  });

  it('leaves an upward drag on the list to scroll it', async () => {
    const { sheet, onClosed } = renderSheet();

    expect(touchDrag(screen.getByText('Lovely!'), [100, 400], [100, 200])).toBe(
      true
    );

    expect(sheet.style.transform).toBe('');
    await settle();
    expect(onClosed).not.toHaveBeenCalled();
  });

  it('leaves a sideways swipe alone', async () => {
    const { sheet, onClosed } = renderSheet();
    const row = screen.getByText('Lovely!');

    touchStart(row, [100, 300]);
    expect(touchMove(row, [160, 305])).toBe(true);
    expect(touchMove(row, [160, 460])).toBe(true);
    touchEnd(row, [160, 460]);

    expect(sheet.style.transform).toBe('');
    await settle();
    expect(onClosed).not.toHaveBeenCalled();
  });

  it('springs back when let go too soon', async () => {
    const { sheet, onClosed } = renderSheet();
    const row = screen.getByText('Lovely!');

    touchStart(row, [100, 300]);
    touchMove(row, [100, 330]);
    expect(sheet.style.transform).toBe('translateY(30px)');
    touchEnd(row, [100, 330]);

    expect(sheet.style.transform).toBe('');
    await settle();
    expect(onClosed).not.toHaveBeenCalled();
  });

  it('puts the sheet back when a second finger comes down', async () => {
    const { sheet, onClosed } = renderSheet();
    const row = screen.getByText('Lovely!');

    touchStart(row, [100, 300]);
    touchMove(row, [100, 420]);
    touchStart(row, [100, 420], [200, 300]);
    expect(sheet.style.transform).toBe('');
    touchEnd(row, [100, 420]);

    await settle();
    expect(onClosed).not.toHaveBeenCalled();
  });

  it('drags from a quick reaction without sending it', async () => {
    const { onClosed, onReact } = renderSheet();

    expect(
      touchDrag(
        screen.getByRole('button', { name: 'React 🔥' }),
        [60, 500],
        [60, 660]
      )
    ).toBe(false);

    await waitFor(() => expect(onClosed).toHaveBeenCalledTimes(1));
    expect(onReact).not.toHaveBeenCalled();
  });

  it('still answers taps on its buttons', async () => {
    const { onClosed, onReact, onRequestClose } = renderSheet();
    const react = screen.getByRole('button', { name: 'React 😂' });
    const close = screen.getByRole('button', { name: 'Close replies' });

    touchStart(react, [120, 500]);
    touchMove(react, [121, 502]);
    touchEnd(react, [121, 502]);
    fireEvent.click(react);
    touchStart(close, [300, 20]);
    touchEnd(close, [300, 20]);
    fireEvent.click(close);

    expect(onReact).toHaveBeenCalledWith('😂');
    expect(onRequestClose).toHaveBeenCalledTimes(1);
    await settle();
    expect(onClosed).not.toHaveBeenCalled();
  });

  it('does not drag from inside the reply box, so its words can be selected', async () => {
    const { sheet, onClosed } = renderSheet();

    expect(
      touchDrag(
        screen.getByRole('textbox', { name: 'Reply' }),
        [150, 560],
        [150, 720]
      )
    ).toBe(true);

    expect(sheet.style.transform).toBe('');
    await settle();
    expect(onClosed).not.toHaveBeenCalled();
  });

  it('drags from around the reply box', async () => {
    const { onClosed } = renderSheet();

    touchDrag(
      screen.getByText('Replies are public on QDN.'),
      [150, 600],
      [150, 760]
    );

    await waitFor(() => expect(onClosed).toHaveBeenCalledTimes(1));
  });

  it('puts the keyboard down as it is dragged away, but not when it springs back', async () => {
    const { onClosed } = renderSheet();
    const input = screen.getByRole('textbox', { name: 'Reply' });
    const row = screen.getByText('Lovely!');
    act(() => input.focus());

    touchDrag(row, [100, 300], [100, 330]);
    expect(input).toHaveFocus();

    touchDrag(row, [100, 300], [100, 460]);
    expect(input).not.toHaveFocus();
    await waitFor(() => expect(onClosed).toHaveBeenCalledTimes(1));
  });

  it('keeps following a drag begun on the spinner once the replies replace it', async () => {
    const { sheet, onClosed, rerender } = renderSheet({
      replies: null,
      loading: true,
    });
    const spinner = screen.getByRole('progressbar', {
      name: 'Loading replies',
    });

    touchStart(spinner, [100, 300]);
    touchMove(spinner, [100, 330]);
    rerender({ replies: [reply('cat', 'Lovely!', 1)], loading: false });
    expect(spinner).not.toBeInTheDocument();
    expect(touchMove(spinner, [100, 460])).toBe(false);
    expect(sheet.style.transform).toBe('translateY(160px)');
    touchEnd(spinner, [100, 460]);

    await waitFor(() => expect(onClosed).toHaveBeenCalledTimes(1));
  });

  it('springs back from a drag on a sent reply that is confirmed mid-drag', async () => {
    const replies = [reply('cat', 'Lovely!', 1)];
    const { sheet, onClosed, rerender } = renderSheet({
      replies: [...replies, sending('Me too', 2)],
    });
    const row = screen.getByText('Me too');

    touchStart(row, [100, 300]);
    touchMove(row, [100, 320]);
    rerender({ replies: [...replies, reply('bob', 'Me too', 2)] });
    expect(row).not.toBeInTheDocument();
    touchMove(row, [100, 340]);
    expect(sheet.style.transform).toBe('translateY(40px)');
    // Held still before letting go, so the release isn't read as a flick
    // however long the rerender above took.
    await act(() => new Promise<void>((resolve) => setTimeout(resolve, 120)));
    touchEnd(row, [100, 340]);

    expect(sheet.style.transform).toBe('');
    await settle();
    expect(onClosed).not.toHaveBeenCalled();
  });

  it('drags from an icon without pressing its button', async () => {
    const { onClosed, onRequestClose } = renderSheet();
    const close = screen.getByRole('button', { name: 'Close replies' });

    touchDrag(close.querySelector('svg') as SVGElement, [300, 20], [300, 180]);

    await waitFor(() => expect(onClosed).toHaveBeenCalledTimes(1));
    expect(onRequestClose).not.toHaveBeenCalled();
  });

  it('stops listening to the touched element once the drag ends', () => {
    renderSheet();
    const row = screen.getByText('Lovely!');
    const added = vi.spyOn(row, 'addEventListener');
    const removed = vi.spyOn(row, 'removeEventListener');
    const listeners = (calls: unknown[][]) =>
      calls.map(([type, listener]) => [type, listener]);

    touchDrag(row, [100, 300], [100, 330]);

    expect(listeners(added.mock.calls).map(([type]) => type)).toEqual([
      'touchmove',
      'touchend',
      'touchcancel',
    ]);
    expect(listeners(removed.mock.calls)).toEqual(listeners(added.mock.calls));
  });

  it('drags from the likes list too', async () => {
    const { onClosed } = renderSheet({
      tab: 'likes',
      likers: [{ userName: 'eve' } as RevRepliesSheetProps['likers'][number]],
      likeCount: 1,
    });

    touchDrag(screen.getByText('eve'), [100, 300], [100, 460]);

    await waitFor(() => expect(onClosed).toHaveBeenCalledTimes(1));
  });

  it('still drags by the top with a mouse', async () => {
    const { sheet, onClosed } = renderSheet();
    const header = screen.getByRole('tablist').parentElement as HTMLElement;

    fireEvent.pointerDown(header, {
      pointerId: 1,
      pointerType: 'mouse',
      button: 0,
      clientY: 100,
    });
    fireEvent.pointerMove(header, { pointerId: 1, clientY: 130 });
    expect(sheet.style.transform).toBe('translateY(30px)');
    fireEvent.pointerMove(header, { pointerId: 1, clientY: 260 });
    fireEvent.pointerUp(header, { pointerId: 1, clientY: 260 });

    await waitFor(() => expect(onClosed).toHaveBeenCalledTimes(1));
  });

  it('follows a touch on the top by its touch events alone', async () => {
    const { sheet, onClosed } = renderSheet();
    const header = screen.getByRole('tablist').parentElement as HTMLElement;

    fireEvent.pointerDown(header, {
      pointerId: 2,
      pointerType: 'touch',
      clientY: 100,
    });
    touchStart(header, [200, 100]);
    fireEvent.pointerMove(header, { pointerId: 2, clientY: 260 });
    touchMove(header, [200, 130]);
    expect(sheet.style.transform).toBe('translateY(30px)');
    fireEvent.pointerUp(header, { pointerId: 2, clientY: 260 });
    touchEnd(header, [200, 130]);

    expect(sheet.style.transform).toBe('');
    await settle();
    expect(onClosed).not.toHaveBeenCalled();
  });
});

describe('RevRepliesSheet SuperLikes', () => {
  it('lists who SuperLiked in the Likes tab, even with no likes', () => {
    const onOpenProfile = vi.fn();
    const { list } = renderSheet({
      tab: 'likes',
      onOpenProfile,
      superLikers: [
        {
          name: 'eve',
          emoji: '🚀',
          total: 25,
          count: 2,
          latest: 1,
          pending: false,
          superLikes: [
            {
              name: 'eve',
              identifier: 'sl-1',
              postId: 'rev-1',
              author: 'ann',
              signature: 'sig',
              emoji: '🚀',
              created: 1,
              amount: 20,
              message: 'Brilliant',
            },
          ],
        },
      ],
    });

    expect(list).toHaveTextContent('eve🚀 25 QORTBrilliant');
    expect(list).not.toHaveTextContent('No likes yet');
    fireEvent.click(screen.getByRole('button', { name: 'eve' }));
    expect(onOpenProfile).toHaveBeenCalledWith('eve');
  });
});
