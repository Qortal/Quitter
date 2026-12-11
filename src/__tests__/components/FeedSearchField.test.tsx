import { afterEach, describe, expect, it, vi } from 'vitest';
import { act, fireEvent, render, screen } from '@testing-library/react';
import { ThemeProvider, createTheme } from '@mui/material/styles';
import {
  FeedSearchField,
  TYPE_SEARCH_PAUSE_MS,
} from '../../components/feedSearch/FeedSearchField';

function renderField(
  props: Partial<React.ComponentProps<typeof FeedSearchField>> = {}
) {
  const onOpenChange = vi.fn();
  const onSearch = vi.fn((query: string) => query);
  const onClear = vi.fn();
  const view = render(
    <ThemeProvider theme={createTheme()}>
      <FeedSearchField
        activeQuery=""
        onSearch={onSearch}
        onClear={onClear}
        compact={false}
        onOpenChange={onOpenChange}
        {...props}
      />
    </ThemeProvider>
  );
  const input = screen.getByRole('textbox', {
    name: 'Search posts',
  }) as HTMLInputElement;
  return { ...view, input, onOpenChange, onSearch, onClear };
}

describe('FeedSearchField', () => {
  it('is open on a wide row, and never asks the feed buttons to move', () => {
    const { onOpenChange } = renderField();
    expect(screen.getByRole('search')).toHaveAttribute('data-open', 'true');
    expect(onOpenChange).toHaveBeenLastCalledWith(false);
  });

  it('searches on Enter with the words typed', () => {
    const { input, onSearch } = renderField();
    fireEvent.change(input, { target: { value: '  hello world ' } });
    fireEvent.submit(input.closest('form')!);
    expect(onSearch).toHaveBeenCalledWith('hello world');
  });

  it('does nothing for an empty search', () => {
    const { input, onSearch, onClear } = renderField();
    fireEvent.submit(input.closest('form')!);
    expect(onSearch).not.toHaveBeenCalled();
    expect(onClear).not.toHaveBeenCalled();
  });

  it('shows what the search returns, empty after a hashtag', () => {
    const { input } = renderField({ onSearch: () => '' });
    fireEvent.change(input, { target: { value: '#qortal' } });
    fireEvent.submit(input.closest('form')!);
    expect(input.value).toBe('');
  });

  it('is a round button on a narrow row until it is used', () => {
    const { input, onOpenChange } = renderField({ compact: true });
    const field = screen.getByRole('search');
    expect(field).toHaveAttribute('data-open', 'false');
    expect(screen.queryByRole('button', { name: 'Clear search' })).toBeNull();

    fireEvent.mouseDown(field);
    expect(document.activeElement).toBe(input);
    expect(field).toHaveAttribute('data-open', 'true');
    expect(onOpenChange).toHaveBeenLastCalledWith(true);

    fireEvent.blur(input);
    expect(field).toHaveAttribute('data-open', 'false');
    expect(onOpenChange).toHaveBeenLastCalledWith(false);
  });

  it('stays open on a narrow row while a search shows', () => {
    const { onOpenChange } = renderField({
      compact: true,
      activeQuery: 'news',
    });
    expect(screen.getByRole('search')).toHaveAttribute('data-open', 'true');
    expect(onOpenChange).toHaveBeenLastCalledWith(true);
  });

  it('clears the search with the × button', () => {
    const { input, onClear } = renderField({ activeQuery: 'news' });
    expect(input.value).toBe('news');
    fireEvent.click(screen.getByRole('button', { name: 'Clear search' }));
    expect(onClear).toHaveBeenCalled();
    expect(input.value).toBe('');
  });

  describe('while typing', () => {
    afterEach(() => {
      vi.useRealTimers();
    });

    function pause(ms = TYPE_SEARCH_PAUSE_MS) {
      act(() => {
        vi.advanceTimersByTime(ms);
      });
    }

    it('searches from three characters, once typing pauses', () => {
      vi.useFakeTimers();
      const { input, onSearch } = renderField();
      fireEvent.change(input, { target: { value: 'ne' } });
      pause();
      expect(onSearch).not.toHaveBeenCalled();

      fireEvent.change(input, { target: { value: 'new' } });
      pause(TYPE_SEARCH_PAUSE_MS - 1);
      fireEvent.change(input, { target: { value: 'news  of ' } });
      pause(TYPE_SEARCH_PAUSE_MS - 1);
      expect(onSearch).not.toHaveBeenCalled();
      pause(1);
      expect(onSearch).toHaveBeenCalledTimes(1);
      expect(onSearch).toHaveBeenCalledWith('news of');
      // What was typed stays as typed, trailing space and all.
      expect(input.value).toBe('news  of ');
    });

    it('leaves a hashtag or a name for Enter', () => {
      vi.useFakeTimers();
      const { input, onSearch } = renderField();
      fireEvent.change(input, { target: { value: '#qortal' } });
      pause();
      fireEvent.change(input, { target: { value: '@Simon' } });
      pause();
      expect(onSearch).not.toHaveBeenCalled();
    });

    it('searches at once on Enter, and not again after the pause', () => {
      vi.useFakeTimers();
      const { input, onSearch } = renderField();
      fireEvent.change(input, { target: { value: 'go' } });
      fireEvent.submit(input.closest('form')!);
      expect(onSearch).toHaveBeenCalledWith('go');
      fireEvent.change(input, { target: { value: 'gold' } });
      fireEvent.submit(input.closest('form')!);
      pause();
      expect(onSearch).toHaveBeenCalledTimes(2);
      expect(onSearch).toHaveBeenLastCalledWith('gold');
    });

    it('keeps what was typed since when the results come in', () => {
      vi.useFakeTimers();
      const { input, onSearch, rerender } = renderField();
      fireEvent.change(input, { target: { value: 'cats' } });
      pause();
      expect(onSearch).toHaveBeenCalledWith('cats');
      fireEvent.change(input, { target: { value: 'cats and' } });
      rerender(
        <ThemeProvider theme={createTheme()}>
          <FeedSearchField
            activeQuery="cats"
            onSearch={onSearch}
            onClear={vi.fn()}
            compact={false}
          />
        </ThemeProvider>
      );
      expect(input.value).toBe('cats and');
    });

    it('goes back to the feed when the search is rubbed out', () => {
      vi.useFakeTimers();
      const { input, onClear, onSearch } = renderField({
        activeQuery: 'news',
      });
      fireEvent.change(input, { target: { value: '' } });
      expect(onClear).toHaveBeenCalledTimes(1);
      pause();
      expect(onSearch).not.toHaveBeenCalled();
    });
  });
});
