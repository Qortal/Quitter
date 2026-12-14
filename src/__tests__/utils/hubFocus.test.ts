import { afterEach, describe, expect, it, vi } from 'vitest';
import { takeBackKeyboard } from '../../utils/hubFocus';

describe('takeBackKeyboard', () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it("takes the keyboard back once Hub's prompt has kept it", () => {
    vi.spyOn(document, 'hasFocus').mockReturnValue(false);
    const focus = vi.spyOn(window, 'focus').mockImplementation(() => {});
    takeBackKeyboard();
    expect(focus).toHaveBeenCalledTimes(1);
  });

  it('leaves the keyboard alone when Torq still has it', () => {
    vi.spyOn(document, 'hasFocus').mockReturnValue(true);
    const focus = vi.spyOn(window, 'focus').mockImplementation(() => {});
    takeBackKeyboard();
    expect(focus).not.toHaveBeenCalled();
  });

  it('never takes it while the page is hidden', () => {
    vi.spyOn(document, 'hasFocus').mockReturnValue(false);
    vi.spyOn(document, 'visibilityState', 'get').mockReturnValue('hidden');
    const focus = vi.spyOn(window, 'focus').mockImplementation(() => {});
    takeBackKeyboard();
    expect(focus).not.toHaveBeenCalled();
  });
});
