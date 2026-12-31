import { describe, it, expect, vi } from 'vitest';
import { act, fireEvent, render, screen } from '@testing-library/react';
import { ThemeProvider, createTheme } from '@mui/material/styles';

vi.mock('qapp-core', () => ({
  showError: vi.fn(),
  showSuccess: vi.fn(),
}));

vi.mock('../../hooks/useMediaInfo', () => ({
  useMediaInfo: () => ({ isHEVC: () => false }),
}));

vi.mock('../../hooks/useVideoMetadata', () => ({
  useVideoMetadata: () => ({ videosWithMetadata: [], isLoading: false }),
}));

import { NewPostInput } from '../../components/NewPostInput';
import { createTestStore, jotaiWrapper } from '../../test/jotaiTestHelpers';

function renderComposer() {
  const Wrapper = jotaiWrapper(createTestStore());
  return render(
    <Wrapper>
      <ThemeProvider theme={createTheme()}>
        <NewPostInput userName="alice" />
      </ThemeProvider>
    </Wrapper>
  );
}

function spyInnerHtmlSetter(element: HTMLElement) {
  const descriptor = Object.getOwnPropertyDescriptor(
    Element.prototype,
    'innerHTML'
  );
  const setter = vi.fn((value: string) => {
    descriptor!.set!.call(element, value);
  });
  Object.defineProperty(element, 'innerHTML', {
    configurable: true,
    get() {
      return descriptor!.get!.call(this);
    },
    set(value: string) {
      setter(value);
    },
  });
  return setter;
}

describe('NewPostInput mobile IME', () => {
  it('does not rebuild editor HTML on each input event', () => {
    renderComposer();
    const editor = screen.getByTestId('new-post-composer');
    editor.textContent = 'Why did I';
    const setter = spyInnerHtmlSetter(editor);

    fireEvent.input(editor);

    expect(setter).not.toHaveBeenCalled();
    expect(editor.textContent).toBe('Why did I');
  });

  it('lets IME replace the composing word instead of concatenating predictions', () => {
    renderComposer();
    const editor = screen.getByTestId('new-post-composer');

    fireEvent.compositionStart(editor);
    for (const chunk of ['notif', 'notificat', 'notification']) {
      editor.textContent = chunk;
      fireEvent.input(editor, {
        nativeEvent: { isComposing: true, inputType: 'insertCompositionText' },
      });
    }
    fireEvent.compositionEnd(editor);

    expect(editor.textContent).toBe('notification');
    expect(editor.textContent).not.toMatch(/notif.*notif/);
  });

  it('inserts one line of space per Enter', async () => {
    renderComposer();
    const editor = screen.getByTestId('new-post-composer');
    editor.textContent = 'Hello';
    fireEvent.input(editor);

    const text = editor.firstChild as Text;
    const range = document.createRange();
    range.setStart(text, 5);
    range.collapse(true);
    const selection = window.getSelection()!;
    selection.removeAllRanges();
    selection.addRange(range);

    fireEvent.keyDown(editor, { key: 'Enter' });
    expect(editor.textContent).toBe('Hello\n\n');

    await act(async () => {
      await Promise.resolve();
    });
    fireEvent.keyDown(editor, { key: 'Enter' });
    expect(editor.textContent).toBe('Hello\n\n\n');

    await act(async () => {
      await Promise.resolve();
    });
    fireEvent.keyDown(editor, { key: 'Enter' });
    expect(editor.textContent).toBe('Hello\n\n\n\n');
  });
});
