import { describe, it, expect } from 'vitest';
import {
  EditHistory,
  editKindOfInput,
  matchHistoryShortcut,
} from '../../utils/composerHistory';

const caret = (offset: number) => ({ field: 'lead' as const, offset });
const makeHistory = () => new EditHistory<string, 'lead'>((state) => state);

const key = (init: KeyboardEventInit) => new KeyboardEvent('keydown', init);

describe('EditHistory', () => {
  it('undoes and redoes step by step', () => {
    const history = makeHistory();
    history.start('', caret(0));
    history.record('one', caret(3), 'other', 0);
    history.record('one\n\n', caret(5), 'other', 10);
    history.record('one\n\ntwo', caret(8), 'other', 20);

    expect(history.undo()?.state).toBe('one\n\n');
    expect(history.undo()?.state).toBe('one');
    expect(history.undo()?.state).toBe('');
    expect(history.undo()).toBeNull();
    expect(history.redo()?.state).toBe('one');
    expect(history.redo()).toEqual({ state: 'one\n\n', caret: caret(5) });
  });

  it('runs typing into one step until a pause', () => {
    const history = makeHistory();
    history.start('', caret(0));
    history.record('h', caret(1), 'insert', 0);
    history.record('he', caret(2), 'insert', 300);
    history.record('hey', caret(3), 'insert', 600);
    history.record('hey there', caret(9), 'insert', 3000);

    expect(history.undo()?.state).toBe('hey');
    expect(history.undo()?.state).toBe('');
  });

  it('keeps typing and deleting apart', () => {
    const history = makeHistory();
    history.start('', caret(0));
    history.record('abc', caret(3), 'insert', 0);
    history.record('ab', caret(2), 'delete', 100);

    expect(history.undo()?.state).toBe('abc');
  });

  it('starts a new step when the caret moved before typing', () => {
    const history = makeHistory();
    history.start('', caret(0));
    history.record('hello world', caret(11), 'insert', 0);
    history.noteCaret(caret(5));
    history.record('hello big world', caret(9), 'insert', 100);

    // Back where the caret was put, not at the end.
    expect(history.undo()).toEqual({ state: 'hello world', caret: caret(5) });
  });

  it('puts a change nobody made into the step before it', () => {
    const history = makeHistory();
    history.start('', caret(0));
    history.record('#torq', caret(5), 'insert', 0);
    history.record('<span>#torq</span>', null, 'settle', 50);

    expect(history.undo()?.state).toBe('');
    expect(history.redo()?.state).toBe('<span>#torq</span>');
  });

  it('drops what could be redone once something new is written', () => {
    const history = makeHistory();
    history.start('', caret(0));
    history.record('a', caret(1), 'other', 0);
    history.record('ab', caret(2), 'other', 10);
    history.undo();
    history.record('ac', caret(2), 'other', 20);

    expect(history.canRedo).toBe(false);
    expect(history.undo()?.state).toBe('a');
  });

  it('never runs new typing into a step it came back to', () => {
    const history = makeHistory();
    history.start('', caret(0));
    history.record('a', caret(1), 'insert', 0);
    history.record('a b', caret(3), 'insert', 2000);
    history.undo();
    history.record('a!', caret(2), 'insert', 2100);

    expect(history.undo()?.state).toBe('a');
  });

  it('ignores a state that is the same as the last', () => {
    const history = makeHistory();
    history.start('x', caret(1));
    expect(history.record('x', caret(1), 'other')).toBe(false);
    expect(history.canUndo).toBe(false);
  });

  it('keeps only as many steps as its limit', () => {
    const history = new EditHistory<string, 'lead'>((state) => state, {
      limit: 2,
    });
    history.start('', null);
    history.record('a', null, 'other', 0);
    history.record('b', null, 'other', 10);
    history.record('c', null, 'other', 20);

    expect(history.undo()?.state).toBe('b');
    expect(history.undo()?.state).toBe('a');
    expect(history.undo()).toBeNull();
  });

  it('records nothing before it starts', () => {
    const history = makeHistory();
    expect(history.record('a', null, 'other')).toBe(false);
    expect(history.started).toBe(false);
  });
});

describe('editKindOfInput', () => {
  it('sorts typing, deleting and the rest', () => {
    expect(editKindOfInput('insertText')).toBe('insert');
    expect(editKindOfInput('insertCompositionText')).toBe('insert');
    expect(editKindOfInput('deleteContentBackward')).toBe('delete');
    expect(editKindOfInput('deleteWordBackward')).toBe('delete');
    expect(editKindOfInput('insertParagraph')).toBe('other');
    expect(editKindOfInput('formatBold')).toBe('other');
  });
});

describe('matchHistoryShortcut', () => {
  it('reads Ctrl and Cmd with Z and Y', () => {
    expect(matchHistoryShortcut(key({ key: 'z', ctrlKey: true }))).toBe('undo');
    expect(matchHistoryShortcut(key({ key: 'z', metaKey: true }))).toBe('undo');
    expect(
      matchHistoryShortcut(key({ key: 'Z', ctrlKey: true, shiftKey: true }))
    ).toBe('redo');
    expect(
      matchHistoryShortcut(key({ key: 'z', metaKey: true, shiftKey: true }))
    ).toBe('redo');
    expect(matchHistoryShortcut(key({ key: 'y', ctrlKey: true }))).toBe('redo');
  });

  it('leaves other keys alone', () => {
    expect(matchHistoryShortcut(key({ key: 'z' }))).toBeNull();
    expect(
      matchHistoryShortcut(key({ key: 'z', ctrlKey: true, altKey: true }))
    ).toBeNull();
    expect(matchHistoryShortcut(key({ key: 'b', ctrlKey: true }))).toBeNull();
  });

  it('goes by the letter on Latin layouts, by place on others', () => {
    // AZERTY: the key that types "w" sits where Z is on QWERTY.
    expect(
      matchHistoryShortcut(key({ key: 'w', code: 'KeyZ', ctrlKey: true }))
    ).toBeNull();
    expect(
      matchHistoryShortcut(key({ key: 'z', code: 'KeyW', ctrlKey: true }))
    ).toBe('undo');
    // Russian: the Z key types "я".
    expect(
      matchHistoryShortcut(key({ key: 'я', code: 'KeyZ', ctrlKey: true }))
    ).toBe('undo');
  });
});
