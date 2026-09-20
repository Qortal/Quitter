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
