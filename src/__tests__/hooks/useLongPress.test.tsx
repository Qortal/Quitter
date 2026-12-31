import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { act, fireEvent, render, screen } from '@testing-library/react';
import { LONG_PRESS_MS, useLongPress } from '../../hooks/useLongPress';

function Photo({
  onLongPress,
  onClick,
}: {
  onLongPress: (target: HTMLImageElement) => void;
  onClick: () => void;
}) {
  const press = useLongPress<HTMLImageElement>(onLongPress);
  return <img alt="photo" onClick={onClick} {...press} />;
}

function setup() {
  const onLongPress = vi.fn();
  const onClick = vi.fn();
  render(<Photo onLongPress={onLongPress} onClick={onClick} />);
  return { onLongPress, onClick, photo: screen.getByAltText('photo') };
}

describe('useLongPress', () => {
  beforeEach(() => {
    vi.useFakeTimers();
  });
  afterEach(() => {
    vi.useRealTimers();
  });

  it('fires after a finger rests, and the lifting tap does not click', () => {
    const { onLongPress, onClick, photo } = setup();

    fireEvent.pointerDown(photo, {
      pointerType: 'touch',
      clientX: 10,
      clientY: 10,
    });
    act(() => {
      vi.advanceTimersByTime(LONG_PRESS_MS);
    });
    expect(onLongPress).toHaveBeenCalledWith(photo);

    fireEvent.pointerUp(photo, { pointerType: 'touch' });
    fireEvent.click(photo);
    expect(onClick).not.toHaveBeenCalled();

    // The next ordinary tap clicks again.
    fireEvent.pointerDown(photo, {
      pointerType: 'touch',
      clientX: 10,
      clientY: 10,
    });
    fireEvent.pointerUp(photo, { pointerType: 'touch' });
    fireEvent.click(photo);
    expect(onClick).toHaveBeenCalledTimes(1);
  });

  it('keeps the phone image menu closed during a press', () => {
    const { photo } = setup();
    fireEvent.pointerDown(photo, {
      pointerType: 'touch',
      clientX: 10,
      clientY: 10,
    });
    const menu = new MouseEvent('contextmenu', {
      bubbles: true,
      cancelable: true,
    });
    photo.dispatchEvent(menu);
    expect(menu.defaultPrevented).toBe(true);
  });

  it('lets a scroll through, and leaves a quick tap as a tap', () => {
    const { onLongPress, onClick, photo } = setup();

    fireEvent.pointerDown(photo, {
      pointerType: 'touch',
      clientX: 10,
      clientY: 10,
    });
    fireEvent.pointerMove(photo, {
      pointerType: 'touch',
      clientX: 10,
      clientY: 40,
    });
    act(() => {
      vi.advanceTimersByTime(LONG_PRESS_MS * 2);
    });
    expect(onLongPress).not.toHaveBeenCalled();

    fireEvent.pointerDown(photo, {
      pointerType: 'touch',
      clientX: 10,
      clientY: 10,
    });
    act(() => {
      vi.advanceTimersByTime(LONG_PRESS_MS / 3);
    });
    fireEvent.pointerUp(photo, { pointerType: 'touch' });
    fireEvent.click(photo);
    act(() => {
      vi.advanceTimersByTime(LONG_PRESS_MS);
    });
    expect(onLongPress).not.toHaveBeenCalled();
    expect(onClick).toHaveBeenCalledTimes(1);
  });

  it('leaves a mouse alone so a right click still opens the browser menu', () => {
    const { onLongPress, photo } = setup();
    fireEvent.pointerDown(photo, {
      pointerType: 'mouse',
      clientX: 10,
      clientY: 10,
    });
    act(() => {
      vi.advanceTimersByTime(LONG_PRESS_MS * 2);
    });
    expect(onLongPress).not.toHaveBeenCalled();
    const menu = new MouseEvent('contextmenu', {
      bubbles: true,
      cancelable: true,
    });
    photo.dispatchEvent(menu);
    expect(menu.defaultPrevented).toBe(false);
  });
});
