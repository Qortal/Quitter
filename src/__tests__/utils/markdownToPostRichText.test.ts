import { describe, it, expect } from 'vitest';
import {
  clipboardToPostRichHtml,
  extractClipboardHtml,
  insertPostRichHtmlAtCursor,
  markdownToPostRichText,
} from '../../utils/markdownToPostRichText';
import { richTextToPlainText } from '../../utils/postRichText';

describe('markdownToPostRichText', () => {
  it('converts bold, italic, and underline markers', () => {
    expect(markdownToPostRichText('**Bold** and *italic* and ++under++')).toBe(
      '<b>Bold</b> and <i>italic</i> and <u>under</u>'
    );
  });

  it('treats __text__ as bold and _text_ as italic', () => {
    expect(markdownToPostRichText('__Bold__ and _italic_')).toBe(
      '<b>Bold</b> and <i>italic</i>'
    );
  });

  it('does not italicize snake_case words', () => {
    expect(markdownToPostRichText('file_name')).toBe('file_name');
  });

  it('turns dash lines into dash lists and stars into bullets', () => {
    expect(markdownToPostRichText('- Milk\n- Eggs')).toBe(
      '<ul data-list="dash"><li>Milk</li><li>Eggs</li></ul>'
    );
    expect(markdownToPostRichText('* Milk\n* Eggs')).toBe(
      '<ul data-list="disc"><li>Milk</li><li>Eggs</li></ul>'
    );
  });

  it('turns numbered lines into an ordered list', () => {
    expect(markdownToPostRichText('1. First\n2. Second')).toBe(
      '<ol><li>First</li><li>Second</li></ol>'
    );
  });

  it('keeps plain lines apart next to a list', () => {
    const html = markdownToPostRichText('Steps:\nRead this\n\n1. Go');
    expect(html).toBe('Steps:<br>Read this<br><br><ol><li>Go</li></ol>');
    expect(richTextToPlainText(html)).toBe('Steps:\nRead this\n\n1. Go');
  });

  it('keeps each number when blank lines split a numbered list', () => {
    const html = markdownToPostRichText(
      '1. Get a map, for example see\nhttps://example.com/\n\n2. Find the owner.\n\n3. Sort them.'
    );
    expect(html).toBe(
      '<ol><li>Get a map, for example see</li></ol>https://example.com/<br><br>' +
        '<ol start="2"><li>Find the owner.</li></ol><br>' +
        '<ol start="3"><li>Sort them.</li></ol>'
    );
    expect(richTextToPlainText(html)).toBe(
      '1. Get a map, for example see\nhttps://example.com/\n\n2. Find the owner.\n\n3. Sort them.'
    );
  });

  it('maps headings to bold and keeps link text with the URL', () => {
    expect(markdownToPostRichText('# Hello')).toBe('<b>Hello</b>');
    expect(markdownToPostRichText('[Docs](https://example.com)')).toBe(
      'Docs https://example.com'
    );
  });

  it('strikes through leftover strike markers and leaves code as text', () => {
    expect(markdownToPostRichText('~~gone~~ and `code`')).toBe('gone and code');
  });
});

describe('clipboardToPostRichHtml', () => {
  it('prefers compatible HTML when the clipboard already has formatting', () => {
    expect(
      clipboardToPostRichHtml('**ignored**', '<p><strong>Hello</strong></p>')
    ).toBe('<p><b>Hello</b></p>');
  });

  it('falls back to markdown when HTML is only a wrapper', () => {
    expect(clipboardToPostRichHtml('**Hello**', '<p>**Hello**</p>')).toBe(
      '<b>Hello</b>'
    );
  });

  it('extracts a browser paste fragment', () => {
    expect(
      extractClipboardHtml(
        '<html><body><!--StartFragment--><b>Hi</b><!--EndFragment--></body></html>'
      )
    ).toBe('<b>Hi</b>');
  });
});

describe('insertPostRichHtmlAtCursor', () => {
  it('inserts sanitized formatted HTML at the caret', () => {
    const editor = document.createElement('div');
    editor.appendChild(document.createTextNode(''));
    document.body.appendChild(editor);
    const range = document.createRange();
    range.selectNodeContents(editor);
    range.collapse(true);
    const selection = window.getSelection()!;
    selection.removeAllRanges();
    selection.addRange(range);

    expect(insertPostRichHtmlAtCursor('<b>Hello</b>')).toBe(true);
    expect(editor.innerHTML).toContain('<b>Hello</b>');
    editor.remove();
  });
});
