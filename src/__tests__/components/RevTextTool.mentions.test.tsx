import { describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen } from '@testing-library/react';
import { createRef } from 'react';
import { ThemeProvider, createTheme } from '@mui/material/styles';

vi.mock('qapp-core', () =>
  import('../../test/qappCoreMock').then((m) => m.qappCoreModuleMock())
);

// Stable, like the real hook: a new function each render would refetch
// forever.
const fetchFollowed = vi.hoisted(() => async () => [] as string[]);

vi.mock('../../hooks/useFollowingListDB', () => ({
  useFollowedNamesDB: () => fetchFollowed,
}));

const names = vi.hoisted(() => ({ search: vi.fn() }));

vi.mock('../../hooks/useMentionSearch', () => ({
  useMentionSearch: () => ({
    suggestions: ['Q-Tube'],
    isSearching: false,
    search: names.search,
    reset: vi.fn(),
  }),
}));

import { RevTextTool } from '../../components/revs/RevTextTool';

function renderTool() {
  const stageArea = document.createElement('div');
  const plane = document.createElement('div');
  plane.setAttribute('data-rev-stage', '');
  plane.getBoundingClientRect = () =>
    ({ left: 0, top: 0, width: 108, height: 192 }) as DOMRect;
  stageArea.append(plane);
  const stageAreaRef = createRef<HTMLElement>() as { current: HTMLElement };
  stageAreaRef.current = stageArea;
  render(
    <ThemeProvider theme={createTheme()}>
      <RevTextTool
        initial={{
          text: '',
          style: 'classic',
          color: '#ffffff',
          background: 'none',
          align: 'center',
          size: 90,
        }}
        stageScale={0.1}
        onDone={vi.fn()}
        stageAreaRef={stageAreaRef}
        loadComposite={vi.fn(async () => document.createElement('canvas'))}
        onPicking={vi.fn()}
      />
    </ThemeProvider>
  );
  return screen.getByRole('textbox', {
    name: 'Rev text',
  }) as HTMLTextAreaElement;
}

function type(field: HTMLTextAreaElement, value: string) {
  fireEvent.change(field, { target: { value } });
}

const list = () =>
  screen.queryByRole('listbox', { name: 'Mention suggestions' });

describe('RevTextTool names', () => {
  it('treats a picked name as finished while typing goes on', () => {
    const field = renderTool();
    field.focus();

    type(field, '@Q-Tu');
    expect(names.search).toHaveBeenLastCalledWith('Q-Tu');
    fireEvent.click(screen.getByRole('option', { name: /Q-Tube/ }));
    expect(field.value).toBe('@Q-Tube ');
    expect(list()).toBeNull();

    // The caret moves on after the name, and a selection event follows.
    field.setSelectionRange(field.value.length, field.value.length);
    fireEvent.keyUp(field, { key: 'End' });
    expect(list()).toBeNull();

    type(field, '@Q-Tube and more');
    expect(list()).toBeNull();
    expect(names.search).not.toHaveBeenCalledWith('Q-Tube ');

    // Changing the name itself looks it up again.
    type(field, '@Q-Tub');
    expect(list()).not.toBeNull();
    expect(names.search).toHaveBeenLastCalledWith('Q-Tub');
  });

  it('looks up a word an @ was put in front of, and puts the pick there', () => {
    const field = renderTool();
    field.focus();

    // "watch Q-Tube now", then "@" typed in front of "Q-Tube".
    fireEvent.change(field, { target: { value: 'watch @Q-Tu now' } });
    field.setSelectionRange(7, 7);
    fireEvent.keyUp(field, { key: '@' });
    expect(names.search).toHaveBeenLastCalledWith('Q-Tu');

    fireEvent.click(screen.getByRole('option', { name: /Q-Tube/ }));
    expect(field.value).toBe('watch @Q-Tube now');
  });

  it('draws a name with spaces as typed under the field, so the caret stays on its letters', () => {
    const field = renderTool();
    type(field, 'hi @{Biohackers Corner}');
    // The drawn words under the invisible field match it letter for letter.
    const drawn = Array.from((field.parentElement as HTMLElement).children)
      .filter((element) => element !== field)
      .map((element) => element.textContent)
      .join('');
    expect(drawn).toContain('hi @{Biohackers Corner}');
  });
});
