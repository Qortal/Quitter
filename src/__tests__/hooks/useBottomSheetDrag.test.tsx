import { describe, expect, it, vi } from 'vitest';
import { fireEvent, render } from '@testing-library/react';
import { useBottomSheetDrag } from '../../hooks/useBottomSheetDrag';

function Sheet({ onClose }: { onClose: () => void }) {
  const drag = useBottomSheetDrag(onClose);
  return (
    <div ref={drag.paperRef} data-testid="sheet">
      <div data-testid="handle">Handle</div>
      <div data-testid="list" data-sheet-scroll style={{ overflow: 'auto', height: 80 }}>
        Content
      </div>
    </div>
  );
}

describe('useBottomSheetDrag', () => {
  it('closes after a downward drag past the threshold', () => {
    const onClose = vi.fn();
    const { getByTestId } = render(<Sheet onClose={onClose} />);
    const handle = getByTestId('handle');

    fireEvent.pointerDown(handle, { clientY: 80, pointerId: 1 });
    fireEvent.pointerMove(handle, { clientY: 160, pointerId: 1 });
    fireEvent.pointerUp(handle, { clientY: 160, pointerId: 1 });

    expect(onClose).toHaveBeenCalledTimes(1);
  });

  it('stays open after a short drag', () => {
    const onClose = vi.fn();
    const { getByTestId } = render(<Sheet onClose={onClose} />);
    const handle = getByTestId('handle');

    fireEvent.pointerDown(handle, { clientY: 80, pointerId: 1 });
    fireEvent.pointerMove(handle, { clientY: 100, pointerId: 1 });
    fireEvent.pointerUp(handle, { clientY: 100, pointerId: 1 });

    expect(onClose).not.toHaveBeenCalled();
  });

  it('drags the sheet closed from a downward swipe on the feed', () => {
    const onClose = vi.fn();
    const { getByTestId } = render(
      <div>
        <div data-testid="feed">Feed</div>
        <Sheet onClose={onClose} />
      </div>
    );
    const feed = getByTestId('feed');
    const sheet = getByTestId('sheet');

    fireEvent.pointerDown(feed, {
      clientY: 40,
      pointerId: 1,
      pointerType: 'touch',
    });
    fireEvent.pointerMove(feed, {
      clientY: 150,
      pointerId: 1,
      pointerType: 'touch',
    });

    expect(sheet.style.transform).toBe('translateY(110px)');

    fireEvent.pointerUp(feed, {
      clientY: 150,
      pointerId: 1,
      pointerType: 'touch',
    });

    expect(onClose).toHaveBeenCalledTimes(1);
  });

  it('keeps the sheet open after a short swipe on the feed', () => {
    const onClose = vi.fn();
    const { getByTestId } = render(
      <div>
        <div data-testid="feed">Feed</div>
        <Sheet onClose={onClose} />
      </div>
    );

    const feed = getByTestId('feed');
    fireEvent.pointerDown(feed, {
      clientY: 40,
      pointerId: 1,
      pointerType: 'touch',
    });
    fireEvent.pointerMove(feed, {
      clientY: 70,
      pointerId: 1,
      pointerType: 'touch',
    });
    fireEvent.pointerUp(feed, {
      clientY: 70,
      pointerId: 1,
      pointerType: 'touch',
    });

    expect(onClose).not.toHaveBeenCalled();
    expect(getByTestId('sheet').style.transform).toBe('translateY(0)');
  });

  it('does not dismiss when the list is already scrolled', () => {
    const onClose = vi.fn();
    const { getByTestId } = render(<Sheet onClose={onClose} />);
    const list = getByTestId('list');
    Object.defineProperty(list, 'scrollTop', { value: 24, writable: true });

    fireEvent.pointerDown(list, { clientY: 80, pointerId: 1 });
    fireEvent.pointerMove(list, { clientY: 180, pointerId: 1 });
    fireEvent.pointerUp(list, { clientY: 180, pointerId: 1 });

    expect(onClose).not.toHaveBeenCalled();
  });
});
