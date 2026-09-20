import { describe, it, expect } from 'vitest';
import {
  elementToPlainText,
  getPlainTextOffset,
  htmlToPlainText,
  insertPlainTextAtCursor,
} from '../../utils/contentEditableText';

function holder(html: string) {
  const el = document.createElement('div');
  el.innerHTML = html;
  document.body.appendChild(el);
  return el;
}

describe('htmlToPlainText', () => {
  it('keeps a single line unchanged', () => {
    expect(htmlToPlainText('Hello world')).toBe('Hello world');
  });

  it('keeps typed paragraph gaps in a text node', () => {
    const el = holder('');
    el.appendChild(document.createTextNode('Hello\n\nWorld'));
    expect(elementToPlainText(el)).toBe('Hello\n\nWorld');
    el.remove();
  });

  it('turns mobile Enter blocks into a paragraph gap', () => {
    expect(htmlToPlainText('Hello<div>World</div>')).toBe('Hello\n\nWorld');
    expect(htmlToPlainText('<div>Hello</div><div>World</div>')).toBe(
      'Hello\n\nWorld'
    );
  });

  it('keeps a soft line break from <br>', () => {
    expect(htmlToPlainText('Hello<br>World')).toBe('Hello\nWorld');
  });

  it('does not collapse an empty Enter block away from the next paragraph', () => {
    expect(htmlToPlainText('Hello<div><br></div><div>World</div>')).toBe(
      'Hello\n\nWorld'
    );
  });
});

describe('getPlainTextOffset', () => {
  it('counts the paragraph gap before the next block', () => {
    const el = holder('Hello<div>World</div>');
    const world = el.querySelector('div')!.firstChild as Text;
    const range = document.createRange();
    range.setStart(world, 0);
    range.collapse(true);

    expect(getPlainTextOffset(el, range)).toBe('Hello\n\n'.length);
    el.remove();
  });
});

describe('insertPlainTextAtCursor', () => {
  it('inserts a paragraph gap at the caret', () => {
    const el = holder('Hello');
    el.contentEditable = 'true';
    const text = el.firstChild as Text;
    const range = document.createRange();
    range.setStart(text, 5);
    range.collapse(true);
    const selection = window.getSelection()!;
    selection.removeAllRanges();
    selection.addRange(range);

    insertPlainTextAtCursor('\n\n');

    expect(elementToPlainText(el)).toBe('Hello');
    expect(el.textContent).toContain('\n\n');
    el.remove();
  });
});
