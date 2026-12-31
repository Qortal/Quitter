import { describe, it, expect, afterEach } from 'vitest';
import {
  composerChipHtml,
  createComposerChip,
  decorateComposerChips,
  markSelectedChips,
  selectedPlainText,
} from '../../utils/composerChips';
import {
  elementToPlainText,
  setPlainTextCaret,
} from '../../utils/contentEditableText';
import { sanitizePostRichText } from '../../utils/postRichText';

describe('composer chips', () => {
  afterEach(() => {
    document.body.innerHTML = '';
  });

  it('draws an @name with its picture but keeps the text that is published', () => {
    const chip = createComposerChip('@{Simon James}');
    expect(chip.className).toBe('mention');
    expect(chip.getAttribute('contenteditable')).toBe('false');
    expect(chip.getAttribute('data-label')).toBe('Simon James');
    expect(chip.getAttribute('data-initial')).toBe('S');
    expect(chip.style.getPropertyValue('--chip-pic')).toContain(
      '/arbitrary/THUMBNAIL/Simon%20James/qortal_avatar'
    );
    expect(chip.textContent).toBe('@{Simon James}');
  });

  it('draws an app link as its title, filled in from the picker', () => {
    const chip = createComposerChip('qortal://WEBSITE/Simon%20James', {
      app: true,
      title: 'Simon’s Site',
    });
    expect(chip.className).toBe('app-mention');
    expect(chip.getAttribute('data-label')).toBe('Simon’s Site');
    expect(chip.getAttribute('data-service')).toBe('WEBSITE');
    expect(chip.hasAttribute('data-title-pending')).toBe(false);
    expect(chip.textContent).toBe('qortal://WEBSITE/Simon%20James');
  });

  it('builds the same piece from highlighted text, escaping it', () => {
    const holder = document.createElement('div');
    holder.innerHTML = `hi ${composerChipHtml('qortal://APP/A%26B?identifier=go-widget-x', { app: true })} there ${composerChipHtml('@bob')}`;
    const app = holder.querySelector('.app-mention')!;
    expect(app.getAttribute('data-service')).toBe('WIDGET');
    expect(app.getAttribute('data-identifier')).toBe('go-widget-x');
    expect(app.hasAttribute('data-title-pending')).toBe(true);
    expect(holder.querySelector('.mention')?.getAttribute('data-label')).toBe(
      'bob'
    );
    expect(elementToPlainText(holder)).toBe(
      'hi qortal://APP/A%26B?identifier=go-widget-x there @bob'
    );
  });

  it('never puts the caret inside a piece', () => {
    const editor = document.createElement('div');
    editor.contentEditable = 'true';
    editor.append('Hi ', createComposerChip('@bob'), ' there');
    document.body.append(editor);

    // "Hi @b|ob" would land inside the piece: it goes after it instead.
    setPlainTextCaret(editor, 5);
    const range = window.getSelection()!.getRangeAt(0);
    expect(range.startContainer).toBe(editor);
    expect(range.startOffset).toBe(2);
  });

  it('publishes formatted text with the real text, not the drawing', () => {
    const editor = document.createElement('div');
    editor.innerHTML = '<b>Thanks </b>';
    editor.append(createComposerChip('@{Simon James}'), ' and ');
    editor.append(
      createComposerChip('qortal://APP/Q-Tube', { app: true, title: 'Q-Tube' })
    );
    const clean = sanitizePostRichText(editor.innerHTML);
    expect(clean).toBe('<b>Thanks </b>@{Simon James} and qortal://APP/Q-Tube');
  });

  it('marks a piece with no picture so its first letter shows', async () => {
    const editor = document.createElement('div');
    editor.append(createComposerChip('@nobody'));
    decorateComposerChips(editor);
    const chip = editor.querySelector('.mention')!;
    expect(chip.hasAttribute('data-pic-checked')).toBe(true);
  });

  it('shows pieces in a selection as selected, and copies their real text', () => {
    const editor = document.createElement('div');
    editor.contentEditable = 'true';
    editor.append(
      'to ',
      createComposerChip('@{Q MEME}'),
      ' and ',
      createComposerChip('qortal://WEBSITE/Simon%20James', {
        app: true,
        title: 'Site',
      }),
      ' end'
    );
    document.body.append(editor);
    const range = document.createRange();
    range.selectNodeContents(editor);
    const selection = window.getSelection()!;
    selection.removeAllRanges();
    selection.addRange(range);

    markSelectedChips(editor);
    expect(editor.querySelectorAll('[data-in-selection]')).toHaveLength(2);
    expect(selectedPlainText(editor)).toBe(
      'to @{Q MEME} and qortal://WEBSITE/Simon%20James end'
    );

    // Only the words: the pieces aren't selected, and the browser copies.
    const words = document.createRange();
    words.setStart(editor.firstChild!, 0);
    words.setEnd(editor.firstChild!, 2);
    selection.removeAllRanges();
    selection.addRange(words);
    markSelectedChips(editor);
    expect(editor.querySelectorAll('[data-in-selection]')).toHaveLength(0);
    expect(selectedPlainText(editor)).toBeNull();
  });
});
