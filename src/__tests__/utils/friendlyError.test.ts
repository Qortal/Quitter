import { afterEach, describe, expect, it, vi } from 'vitest';
import { showError } from 'qapp-core';
import { FriendlyError } from '../../utils/friendlyError';
import { failureText, showFailure } from '../../utils/showFailure';
import { clearErrorLog, getErrorLog } from '../../utils/errorLog';

vi.mock('qapp-core', () => ({ showError: vi.fn() }));

afterEach(() => {
  vi.mocked(showError).mockClear();
  clearErrorLog();
});

describe('failureText', () => {
  it("shows Torq's own words as they are", () => {
    const error = new FriendlyError('This post is over 5 MB.');

    expect(failureText(error, "Couldn't post. Try again.", 'Post')).toBe(
      'This post is over 5 MB.'
    );
    expect(getErrorLog()).toEqual([]);
  });

  it('keeps raw errors out of the toast and in the error log', () => {
    expect(
      failureText(
        new Error('Error 500: arbitrary data too large'),
        "Couldn't post. Try again.",
        'Post'
      )
    ).toBe("Couldn't post. Try again.");
    expect(getErrorLog()).toEqual([
      expect.objectContaining({
        source: 'Post',
        message: 'Error 500: arbitrary data too large',
      }),
    ]);
  });

  it('handles what Hub rejects with that is not an Error', () => {
    expect(failureText({ error: 'timeout' }, 'Fallback', 'Hub')).toBe(
      'Fallback'
    );
    expect(failureText(undefined, 'Fallback', 'Hub')).toBe('Fallback');
  });
});

describe('showFailure', () => {
  it('says nothing about a request declined in Hub', () => {
    showFailure(new Error('User declined request'), 'Fallback', 'Post');

    expect(showError).not.toHaveBeenCalled();
    expect(getErrorLog()).toEqual([]);
  });

  it('says nothing about another choice it is told of', () => {
    showFailure(
      new Error('The user aborted a request.'),
      "Couldn't save the file. Try again.",
      'Save file',
      /abort/i
    );

    expect(showError).not.toHaveBeenCalled();
  });

  it('shows the toast otherwise', () => {
    showFailure(new Error('offline'), "Couldn't post. Try again.", 'Post');

    expect(showError).toHaveBeenCalledWith("Couldn't post. Try again.");
  });
});
