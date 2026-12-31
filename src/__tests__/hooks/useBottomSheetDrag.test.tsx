import { afterEach, describe, expect, it, vi } from 'vitest';
import { useState } from 'react';
import { act, fireEvent, render } from '@testing-library/react';
import {
  releaseSpeed,
  sheetSnapPoint,
  shouldDismissSheet,
  useBottomSheetDrag,
} from '../../hooks/useBottomSheetDrag';

function Sheet({
  onClose,
  closeAfterSlide,
}: {
  onClose: () => void;
  closeAfterSlide?: boolean;
}) {
  const drag = useBottomSheetDrag(onClose, { closeAfterSlide });
  return (
    <div ref={drag.paperRef} data-testid="sheet">
      <div data-testid="handle">Handle</div>
      <div data-testid="list" data-sheet-scroll style={{ overflow: 'auto', height: 80 }}>
        Content
      </div>
    </div>
  );
}

function ExpandableSheet({
  onClose = () => {},
  onExpandedChange,
}: {
  onClose?: () => void;
  onExpandedChange?: (expanded: boolean) => void;
}) {
  const [expanded, setExpanded] = useState(false);
  const drag = useBottomSheetDrag(onClose, {
    expand: {
      expanded,
      collapsedHeight: 400,
      expandedHeight: 800,
      onExpandedChange: (next) => {
        setExpanded(next);
        onExpandedChange?.(next);
      },
    },
  });
  return (
    <div ref={drag.paperRef} data-testid="sheet" data-expanded={expanded}>
      <div data-testid="handle">Handle</div>
      <div
        data-testid="list"
        data-sheet-scroll
        style={{ overflow: 'auto', height: 80 }}
      >
        Content
      </div>
    </div>
  );
}

function drag(target: Element, fromY: number, toY: number, toX = 0) {
  fireEvent.pointerDown(target, { clientX: 0, clientY: fromY, pointerId: 1 });
  fireEvent.pointerMove(target, { clientX: toX, clientY: toY, pointerId: 1 });
  fireEvent.pointerUp(target, { clientX: toX, clientY: toY, pointerId: 1 });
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

  it('leaves a sideways swipe to the chips it started on', () => {
    const onClose = vi.fn();
    const { getByTestId } = render(<Sheet onClose={onClose} />);
    const sheet = getByTestId('sheet');

    fireEvent.pointerDown(getByTestId('handle'), {
      clientX: 200,
      clientY: 80,
      pointerId: 1,
    });
    fireEvent.pointerMove(getByTestId('handle'), {
      clientX: 100,
      clientY: 160,
      pointerId: 1,
    });

    expect(sheet.style.transform).toBe('');
    fireEvent.pointerUp(getByTestId('handle'), { clientY: 160, pointerId: 1 });
    expect(onClose).not.toHaveBeenCalled();
  });

  describe('pointer capture', () => {
    const mouse = (clientY: number) => ({
      clientY,
      pointerId: 7,
      pointerType: 'mouse',
      button: 0,
    });

    it('leaves a mouse click to the button it lands on', () => {
      const { getByTestId } = render(<Sheet onClose={() => {}} />);
      const capture = vi.fn();
      getByTestId('sheet').setPointerCapture = capture;
      const handle = getByTestId('handle');

      fireEvent.pointerDown(handle, mouse(80));
      fireEvent.pointerMove(handle, mouse(82));
      fireEvent.pointerUp(handle, mouse(82));

      // A captured press sends the click to the sheet, not the button.
      expect(capture).not.toHaveBeenCalled();
    });

    it('captures the pointer once the sheet starts to move', () => {
      const { getByTestId } = render(<Sheet onClose={() => {}} />);
      const capture = vi.fn();
      getByTestId('sheet').setPointerCapture = capture;
      const handle = getByTestId('handle');

      fireEvent.pointerDown(handle, mouse(80));
      fireEvent.pointerMove(handle, mouse(120));
      fireEvent.pointerMove(handle, mouse(140));

      expect(capture).toHaveBeenCalledTimes(1);
      expect(capture).toHaveBeenCalledWith(7);
      fireEvent.pointerUp(handle, mouse(140));
    });
  });

  describe('expanding', () => {
    afterEach(() => {
      vi.useRealTimers();
    });

    it('grows the sheet with an upward drag on the handle', () => {
      const { getByTestId } = render(<ExpandableSheet />);
      const sheet = getByTestId('sheet');
      const handle = getByTestId('handle');

      fireEvent.pointerDown(handle, { clientY: 400, pointerId: 1 });
      fireEvent.pointerMove(handle, { clientY: 350, pointerId: 1 });

      expect(sheet.style.height).toBe('450px');
      expect(sheet.style.transform).toBe('translateY(0px)');

      fireEvent.pointerMove(handle, { clientY: -200, pointerId: 1 });
      expect(sheet.style.height).toBe('800px');
    });

    it('snaps up to the expanded height after a long upward drag', () => {
      vi.useFakeTimers();
      const onExpandedChange = vi.fn();
      const { getByTestId } = render(
        <ExpandableSheet onExpandedChange={onExpandedChange} />
      );
      const sheet = getByTestId('sheet');

      drag(getByTestId('handle'), 400, 300);

      expect(onExpandedChange).toHaveBeenCalledWith(true);
      expect(sheet.style.height).toBe('800px');
      expect(sheet.style.transition).toMatch(/height 240ms/);

      act(() => {
        vi.advanceTimersByTime(300);
      });
      // The sheet's own CSS height takes over once the snap has finished.
      expect(sheet.dataset.expanded).toBe('true');
      expect(sheet.style.height).toBe('');
      expect(sheet.style.transition).toBe('');
    });

    it('settles back after a short upward drag', () => {
      const onExpandedChange = vi.fn();
      const { getByTestId } = render(
        <ExpandableSheet onExpandedChange={onExpandedChange} />
      );

      drag(getByTestId('handle'), 400, 380);

      expect(onExpandedChange).not.toHaveBeenCalled();
      expect(getByTestId('sheet').style.height).toBe('400px');
    });

    it('scrolls the list instead of growing on an upward swipe there', () => {
      const onExpandedChange = vi.fn();
      const { getByTestId } = render(
        <ExpandableSheet onExpandedChange={onExpandedChange} />
      );

      drag(getByTestId('list'), 400, 200);

      expect(onExpandedChange).not.toHaveBeenCalled();
      expect(getByTestId('sheet').style.height).toBe('400px');
    });

    it('shrinks an expanded sheet back without closing it', () => {
      const onClose = vi.fn();
      const onExpandedChange = vi.fn();
      const { getByTestId } = render(
        <ExpandableSheet
          onClose={onClose}
          onExpandedChange={onExpandedChange}
        />
      );
      const handle = getByTestId('handle');
      drag(handle, 400, 300);
      onExpandedChange.mockClear();

      drag(handle, 100, 250);

      expect(onExpandedChange).toHaveBeenCalledWith(false);
      expect(onClose).not.toHaveBeenCalled();
      expect(getByTestId('sheet').style.height).toBe('400px');
    });

    it('closes an expanded sheet dragged well below its resting height', () => {
      const onClose = vi.fn();
      const { getByTestId } = render(<ExpandableSheet onClose={onClose} />);
      const handle = getByTestId('handle');
      drag(handle, 400, 300);

      fireEvent.pointerDown(handle, { clientY: 100, pointerId: 1 });
      fireEvent.pointerMove(handle, { clientY: 600, pointerId: 1 });
      expect(getByTestId('sheet').style.height).toBe('400px');
      expect(getByTestId('sheet').style.transform).toBe('translateY(100px)');
      fireEvent.pointerUp(handle, { clientY: 600, pointerId: 1 });

      expect(onClose).toHaveBeenCalledTimes(1);
    });
  });

  describe('closing', () => {
    afterEach(() => {
      vi.useRealTimers();
      vi.restoreAllMocks();
    });

    it('slides on down from where the finger let go instead of jumping back up', () => {
      const onClose = vi.fn();
      const { getByTestId } = render(<Sheet onClose={onClose} />);
      const sheet = getByTestId('sheet');
      sheet.getBoundingClientRect = () =>
        ({ height: 400, top: 368, bottom: 768 }) as DOMRect;
      const handle = getByTestId('handle');

      fireEvent.pointerDown(handle, { clientY: 80, pointerId: 1 });
      fireEvent.pointerMove(handle, { clientY: 180, pointerId: 1 });
      fireEvent.pointerUp(handle, { clientY: 180, pointerId: 1 });

      expect(onClose).toHaveBeenCalledTimes(1);
      expect(sheet.style.transform).toBe('translateY(432px)');
      expect(sheet.style.transition).toMatch(/^transform \d+ms/);
    });

    it('waits for the slide before closing a sheet that unmounts at once', () => {
      vi.useFakeTimers();
      const onClose = vi.fn();
      const { getByTestId } = render(
        <Sheet onClose={onClose} closeAfterSlide />
      );
      const handle = getByTestId('handle');

      fireEvent.pointerDown(handle, { clientY: 80, pointerId: 1 });
      fireEvent.pointerMove(handle, { clientY: 180, pointerId: 1 });
      fireEvent.pointerUp(handle, { clientY: 180, pointerId: 1 });

      expect(onClose).not.toHaveBeenCalled();
      act(() => {
        vi.advanceTimersByTime(300);
      });
      expect(onClose).toHaveBeenCalledTimes(1);
    });

    it('puts a sheet that stays mounted back in place after the slide', () => {
      vi.useFakeTimers();
      const { getByTestId } = render(<Sheet onClose={() => {}} />);
      const sheet = getByTestId('sheet');
      const handle = getByTestId('handle');

      fireEvent.pointerDown(handle, { clientY: 80, pointerId: 1 });
      fireEvent.pointerMove(handle, { clientY: 180, pointerId: 1 });
      fireEvent.pointerUp(handle, { clientY: 180, pointerId: 1 });
      act(() => {
        vi.advanceTimersByTime(600);
      });

      expect(sheet.style.transform).toBe('');
      expect(sheet.style.transition).toBe('');
    });

    it('closes on a quick flick shorter than the drag distance', () => {
      let now = 1000;
      vi.spyOn(performance, 'now').mockImplementation(() => now);
      const onClose = vi.fn();
      const { getByTestId } = render(<Sheet onClose={onClose} />);
      const handle = getByTestId('handle');

      fireEvent.pointerDown(handle, { clientY: 80, pointerId: 1 });
      now += 20;
      fireEvent.pointerMove(handle, { clientY: 100, pointerId: 1 });
      now += 20;
      fireEvent.pointerMove(handle, { clientY: 120, pointerId: 1 });
      fireEvent.pointerUp(handle, { clientY: 120, pointerId: 1 });

      expect(onClose).toHaveBeenCalledTimes(1);
    });
  });
});

describe('releaseSpeed', () => {
  it('measures only the latest part of the drag', () => {
    expect(
      releaseSpeed(
        [
          { y: 0, at: 0 },
          { y: 10, at: 500 },
          { y: 30, at: 540 },
          { y: 50, at: 580 },
        ],
        590
      )
    ).toBeCloseTo(0.5);
  });

  it('ignores samples too close together to time', () => {
    expect(
      releaseSpeed(
        [
          { y: 0, at: 100 },
          { y: 80, at: 101 },
        ],
        101
      )
    ).toBe(0);
  });
});

describe('sheetSnapPoint', () => {
  it('expands on a quick upward flick shorter than the drag distance', () => {
    expect(sheetSnapPoint('collapsed', 30, 400, -0.8)).toBe('expanded');
  });

  it('stays collapsed when the finger pulls back down at release', () => {
    expect(sheetSnapPoint('collapsed', 120, 400, 1)).toBe('collapsed');
  });

  it('meets the finger halfway when there is little room to grow', () => {
    expect(sheetSnapPoint('collapsed', 50, 90, 0)).toBe('expanded');
  });

  it('never expands a sheet without room to grow', () => {
    expect(sheetSnapPoint('collapsed', 0, 0, -2)).toBe('collapsed');
  });

  it('collapses rather than closes a sheet dragged just below rest', () => {
    expect(sheetSnapPoint('expanded', -10, 400, 0.2)).toBe('collapsed');
  });
});

describe('shouldDismissSheet', () => {
  it('keeps a long drag open when the finger pushes back up at release', () => {
    expect(shouldDismissSheet(120, -1)).toBe(false);
  });

  it('keeps a short slow drag open', () => {
    expect(shouldDismissSheet(40, 0.1)).toBe(false);
  });
});
