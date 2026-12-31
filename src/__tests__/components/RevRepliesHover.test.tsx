import { beforeAll, describe, expect, it, vi } from 'vitest';
import {
  act,
  fireEvent,
  render,
  screen,
  waitFor,
  within,
} from '@testing-library/react';
import { ThemeProvider, createTheme } from '@mui/material/styles';

vi.mock('qapp-core', () =>
  import('../../test/qappCoreMock').then((m) => m.qappCoreModuleMock())
);

import {
  useRevRepliesHover,
  type RevRepliesHoverOptions,
} from '../../components/revs/RevRepliesHover';
import type { RevReplyItem } from '../../hooks/useRevReplies';

// A replies button, as a post has one.
function RepliesButton(options: RevRepliesHoverOptions) {
  const { spot, panel } = useRevRepliesHover(options);
  return (
    <>
      <button type="button" data-testid="rev-replies-hover" {...spot}>
        Replies
      </button>
      {panel}
    </>
  );
}

const NOW = Date.now();
const REV = { name: 'ann', identifier: 'a1' };

function reply(text: string, extra: Partial<RevReplyItem> = {}): RevReplyItem {
  return {
    name: 'cat',
    identifier: `reply-${text}`,
    revName: REV.name,
    revIdentifier: REV.identifier,
    text,
    createdAt: NOW - 60_000,
    ...extra,
  };
}

const pause = (ms: number) =>
  act(() => new Promise((resolve) => setTimeout(resolve, ms)));

function renderHover(
  options: {
    rev?: typeof REV | null;
    replies?: RevReplyItem[] | null;
    waiting?: RevReplyItem[];
  } = {}
) {
  const send = vi.fn(async () => undefined);
  const onOpenChange = vi.fn();
  const onOpenAll = vi.fn();
  const onOpenProfile = vi.fn();
  const onOpenTag = vi.fn();
  const replies = options.replies === undefined ? [] : options.replies;
  render(
    <ThemeProvider theme={createTheme()}>
      <div data-testid="elsewhere">Elsewhere</div>
      <RepliesButton
        rev={options.rev === undefined ? REV : options.rev}
        me="viewer"
        replies={{
          count: replies?.length ?? 2,
          replies,
          loading: false,
          failed: false,
          reload: vi.fn(async () => undefined),
          send,
          remove: vi.fn(async () => undefined),
        }}
        waiting={options.waiting ?? []}
        onOpenChange={onOpenChange}
        onOpenAll={onOpenAll}
        onOpenProfile={onOpenProfile}
        onOpenTag={onOpenTag}
      />
    </ThemeProvider>
  );
  return { send, onOpenChange, onOpenAll, onOpenProfile, onOpenTag };
}

function hover() {
  const spot = screen.getByTestId('rev-replies-hover');
  fireEvent.pointerEnter(spot, { pointerType: 'mouse' });
  return spot;
}

describe('RevRepliesHover', () => {
  // The list loads on first hover; here it is ready, as after a first one.
  beforeAll(async () => {
    await import('../../components/revs/RevPeek');
  });

  it('lists the Rev’s replies over its button when the mouse rests there, oldest first', async () => {
    const { onOpenChange } = renderHover({
      replies: [
        reply('Later', { name: 'dan', createdAt: NOW - 10_000 }),
        reply('First!', { createdAt: NOW - 50_000 }),
      ],
    });
    hover();
    // Not at once: a mouse passing over doesn't open it.
    expect(screen.queryByTestId('rev-peek-replies')).toBeNull();
    const panel = await screen.findByTestId('rev-peek-replies');
    expect(panel).toHaveTextContent('2 replies');
    expect(panel.textContent?.indexOf('First!')).toBeLessThan(
      panel.textContent?.indexOf('Later') ?? 0
    );
    expect(onOpenChange).toHaveBeenLastCalledWith(true);
  });

  it('stays while the mouse moves onto it, and goes when it leaves both', async () => {
    const { onOpenChange } = renderHover({ replies: [reply('First!')] });
    const spot = hover();
    const panel = await screen.findByTestId('rev-peek-replies');
    fireEvent.pointerLeave(spot, { pointerType: 'mouse' });
    fireEvent.pointerEnter(panel, { pointerType: 'mouse' });
    await pause(250);
    expect(screen.getByTestId('rev-peek-replies')).toBeInTheDocument();

    fireEvent.pointerLeave(panel, { pointerType: 'mouse' });
    await waitFor(() =>
      expect(screen.queryByTestId('rev-peek-replies')).toBeNull()
    );
    expect(onOpenChange).toHaveBeenLastCalledWith(false);
  });

  it('sends a reply written in it, and stays while it is written', async () => {
    const { send } = renderHover({ replies: [reply('First!')] });
    const spot = hover();
    const panel = await screen.findByTestId('rev-peek-replies');
    const box = within(panel).getByRole('textbox');
    act(() => box.focus());
    fireEvent.change(box, { target: { value: 'Lovely' } });
    fireEvent.pointerLeave(spot, { pointerType: 'mouse' });
    fireEvent.pointerLeave(panel, { pointerType: 'mouse' });
    await pause(400);
    expect(screen.getByTestId('rev-peek-replies')).toBeInTheDocument();

    fireEvent.click(within(panel).getByRole('button', { name: 'Send reply' }));
    await waitFor(() => expect(send).toHaveBeenCalled());
    expect((send.mock.calls[0] as unknown[])[0]).toBe('Lovely');
  });

  it('shows the reply you sent by scrolling its list, never the page', async () => {
    const intoView = vi.fn();
    const before = Element.prototype.scrollIntoView;
    Element.prototype.scrollIntoView = intoView;
    // The list shows 100 px; the reply just sent sits below that.
    const rects = vi
      .spyOn(Element.prototype, 'getBoundingClientRect')
      .mockImplementation(function (this: Element) {
        return this.getAttribute('data-reply-id') === 'pending-1'
          ? new DOMRect(0, 180, 200, 40)
          : new DOMRect(0, 0, 200, 100);
      });
    try {
      renderHover({
        replies: [
          reply('First!'),
          reply('Mine', {
            name: 'viewer',
            identifier: 'pending-1',
            pending: true,
            createdAt: NOW,
          }),
        ],
      });
      hover();
      const panel = await screen.findByTestId('rev-peek-replies');
      const list = panel.querySelector('[data-sheet-scroll]');
      expect(list?.scrollTop).toBe(120);
      expect(intoView).not.toHaveBeenCalled();
    } finally {
      rects.mockRestore();
      Element.prototype.scrollIntoView = before;
    }
  });

  it('goes with Escape or a click elsewhere, even mid-reply', async () => {
    renderHover({ replies: [reply('First!')] });
    hover();
    let panel = await screen.findByTestId('rev-peek-replies');
    act(() => within(panel).getByRole('textbox').focus());
    fireEvent.keyDown(document, { key: 'Escape' });
    await waitFor(() =>
      expect(screen.queryByTestId('rev-peek-replies')).toBeNull()
    );

    hover();
    panel = await screen.findByTestId('rev-peek-replies');
    // A click inside keeps it.
    fireEvent.pointerDown(panel);
    expect(screen.getByTestId('rev-peek-replies')).toBeInTheDocument();
    fireEvent.pointerDown(screen.getByTestId('elsewhere'));
    await waitFor(() =>
      expect(screen.queryByTestId('rev-peek-replies')).toBeNull()
    );
  });

  it('opens all the replies in the player from See all', async () => {
    const { onOpenAll } = renderHover({ replies: [reply('First!')] });
    hover();
    const panel = await screen.findByTestId('rev-peek-replies');
    fireEvent.click(within(panel).getByText('See all'));
    expect(onOpenAll).toHaveBeenCalledWith(false);
    await waitFor(() =>
      expect(screen.queryByTestId('rev-peek-replies')).toBeNull()
    );
  });

  it('counts your reactions still on their way', async () => {
    renderHover({
      replies: [reply('First!')],
      waiting: [reply('🔥', { name: 'viewer', pending: true, waiting: 'w1' })],
    });
    hover();
    const panel = await screen.findByTestId('rev-peek-replies');
    expect(panel).toHaveTextContent('2 replies');
  });

  it('leaves phones and touch to the tap', async () => {
    renderHover({ replies: [reply('First!')] });
    fireEvent.pointerEnter(screen.getByTestId('rev-replies-hover'), {
      pointerType: 'touch',
    });
    await pause(300);
    expect(screen.queryByTestId('rev-peek-replies')).toBeNull();
  });

  it('leaves a post that isn’t a Rev as it is', async () => {
    const { onOpenChange } = renderHover({ rev: null });
    hover();
    await pause(300);
    expect(screen.queryByTestId('rev-peek-replies')).toBeNull();
    expect(onOpenChange).not.toHaveBeenCalledWith(true);
  });
});
