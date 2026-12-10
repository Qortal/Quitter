import { describe, it, expect } from 'vitest';
import { act, render } from '@testing-library/react';
import { useRef } from 'react';
import { useComposerUndo } from '../../hooks/useComposerUndo';

function Composer() {
  const rootRef = useRef<HTMLDivElement>(null);
  const fieldRef = useRef<HTMLDivElement>(null);
  useComposerUndo<string, 'lead'>({
    rootRef,
    fieldOf: (node) =>
      node && fieldRef.current?.contains(node) ? 'lead' : null,
    editorOf: () => fieldRef.current,
    read: () => fieldRef.current?.innerHTML ?? '',
    apply: (html) => {
      if (fieldRef.current) fieldRef.current.innerHTML = html;
    },
    keyOf: (html) => html,
    isComposing: () => false,
  });
  return (
    <div ref={rootRef}>
      <div ref={fieldRef} contentEditable data-testid="field" />
      <input data-testid="other-input" />
    </div>
  );
}

const settle = () => act(() => new Promise((resolve) => setTimeout(resolve)));

/** Types as the browser would: beforeinput, then the field changes. */
async function edit(field: HTMLElement, html: string, inputType: string) {
  field.dispatchEvent(
    new InputEvent('beforeinput', { bubbles: true, inputType })
  );
  field.innerHTML = html;
  await settle();
}

/** The app rewrites the field itself, as Enter and paste do. */
async function rewrite(field: HTMLElement, html: string, keyName: string) {
  field.dispatchEvent(
    new KeyboardEvent('keydown', { bubbles: true, key: keyName })
  );
  field.innerHTML = html;
  await settle();
}

function press(target: HTMLElement, init: KeyboardEventInit) {
  const event = new KeyboardEvent('keydown', {
    bubbles: true,
    cancelable: true,
    ...init,
  });
  target.dispatchEvent(event);
  return event;
}

describe('useComposerUndo', () => {
  it('undoes the edits the app made itself, then redoes them', async () => {
    const { getByTestId } = render(<Composer />);
    const field = getByTestId('field');
    field.focus();

    await edit(field, 'first line', 'insertText');
    await rewrite(field, 'first line\n\n', 'Enter');
    await edit(field, 'first line\n\nsecond', 'insertText');

    const undo = press(field, { key: 'z', ctrlKey: true });
    expect(undo.defaultPrevented).toBe(true);
    expect(field.innerHTML).toBe('first line\n\n');
    press(field, { key: 'z', ctrlKey: true });
    expect(field.innerHTML).toBe('first line');
    press(field, { key: 'z', ctrlKey: true });
    expect(field.innerHTML).toBe('');

    press(field, { key: 'z', ctrlKey: true, shiftKey: true });
    expect(field.innerHTML).toBe('first line');
    press(field, { key: 'y', ctrlKey: true });
    expect(field.innerHTML).toBe('first line\n\n');
  });

  it('keeps a key pressed straight after undo as its own step', async () => {
    const { getByTestId } = render(<Composer />);
    const field = getByTestId('field');
    field.focus();

    await rewrite(field, 'hello', 'Enter');
    await rewrite(field, 'hello world', 'Enter');
    press(field, { key: 'z', ctrlKey: true });
    // No pause before the next key.
    field.dispatchEvent(
      new InputEvent('beforeinput', { bubbles: true, inputType: 'insertText' })
    );
    field.innerHTML = 'hello!';
    await settle();
    await rewrite(field, 'hello! pasted', 'Enter');

    press(field, { key: 'z', ctrlKey: true });
    expect(field.innerHTML).toBe('hello!');
    press(field, { key: 'z', ctrlKey: true });
    expect(field.innerHTML).toBe('hello');
  });

  it('answers the field menu’s Undo too', async () => {
    const { getByTestId } = render(<Composer />);
    const field = getByTestId('field');
    field.focus();
    await edit(field, 'typed', 'insertText');

    const menuUndo = new InputEvent('beforeinput', {
      bubbles: true,
      cancelable: true,
      inputType: 'historyUndo',
    });
    field.dispatchEvent(menuUndo);

    expect(menuUndo.defaultPrevented).toBe(true);
    expect(field.innerHTML).toBe('');
  });

  it('leaves Ctrl+Z to other inputs in the composer', () => {
    const { getByTestId } = render(<Composer />);
    const input = getByTestId('other-input');
    const event = press(input, { key: 'z', ctrlKey: true });
    expect(event.defaultPrevented).toBe(false);
  });
});
