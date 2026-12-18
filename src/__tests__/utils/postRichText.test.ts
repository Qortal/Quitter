import { describe, it, expect, vi } from 'vitest';
import {
  caretIsAtStartOfListItem,
  getEditorFormatState,
  hasRichFormatting,
  insertNewListItem,
  markNearestList,
  readComposerPublishPayload,
  removeTextFromEditor,
  hashtagQueryAtCaret,
  highlightCompletedHashtags,
  mentionQueryAtCaret,
  replaceHashtagAtCaret,
  replaceMentionQueryAtCursor,
  resolvePublishedRichText,
  richTextToPlainText,
  sanitizePostRichText,
  stripHiddenUrlsFromRichText,
  selectionIsInListItem,
  splitOutOfInlineFormats,
  unwrapListItemAtCaret,
} from '../../utils/postRichText';

describe('sanitizePostRichText', () => {
  it('keeps a numbered list start and drops a bad one', () => {
    expect(sanitizePostRichText('<ol start="4"><li>A</li></ol>')).toBe(
      '<ol start="4"><li>A</li></ol>'
    );
    expect(
      sanitizePostRichText('<ol start="x" onclick="y"><li>A</li></ol>')
    ).toBe('<ol><li>A</li></ol>');
  });

  it('keeps simple formatting and drops scripts', () => {
    expect(
      sanitizePostRichText(
        '<b>Bold</b> and <i>italic</i><script>alert(1)</script>'
      )
    ).toBe('<b>Bold</b> and <i>italic</i>');
  });

  it('converts styled spans from the browser into semantic tags', () => {
    expect(
      sanitizePostRichText(
        '<span style="font-weight: 700">Bold</span> <span style="font-style: italic">Italic</span> <span style="text-decoration: underline">Under</span>'
      )
    ).toBe('<b>Bold</b> <i>Italic</i> <u>Under</u>');
  });

  it('turns headings into bold and keeps link destinations', () => {
    expect(sanitizePostRichText('<h1>Title</h1>')).toBe('<b>Title</b>');
    expect(
      sanitizePostRichText('<a href="https://example.com">Docs</a>')
    ).toBe('Docs https://example.com');
  });

  it('keeps dash lists as data-list="dash"', () => {
    const html = sanitizePostRichText(
      '<ul data-list="dash"><li>One</li><li>Two</li></ul>'
    );
    expect(html).toContain('data-list="dash"');
    expect(html).toContain('<li>One</li>');
  });
});

describe('richTextToPlainText', () => {
  it('uses readable prefixes for lists', () => {
    expect(
      richTextToPlainText('<ul data-list="disc"><li>Milk</li><li>Eggs</li></ul>')
    ).toBe('• Milk\n• Eggs');
    expect(
      richTextToPlainText('<ul data-list="dash"><li>Walk</li><li>Read</li></ul>')
    ).toBe('– Walk\n– Read');
    expect(richTextToPlainText('<ol><li>First</li><li>Second</li></ol>')).toBe(
      '1. First\n2. Second'
    );
  });
});

describe('hasRichFormatting', () => {
  it('ignores plain paragraphs and detects bold or lists', () => {
    expect(hasRichFormatting('hello')).toBe(false);
    expect(hasRichFormatting('<div>hello</div>')).toBe(false);
    expect(hasRichFormatting('<b>hello</b>')).toBe(true);
    expect(hasRichFormatting('<ul><li>hello</li></ul>')).toBe(true);
  });
});

describe('stripHiddenUrlsFromRichText', () => {
  it('removes hidden attachment embeds and empty leftover blocks', () => {
    const html =
      '<p>testo5</p><p><br></p><p>qortal://use-embed/ATTACHMENT?name=a&amp;identifier=b</p>';
    expect(
      stripHiddenUrlsFromRichText(html, (url) => url.includes('ATTACHMENT'))
    ).toBe('<p>testo5</p>');
  });
});

describe('resolvePublishedRichText', () => {
  it('omits HTML that is only wrappers', () => {
    expect(resolvePublishedRichText('<div>plain</div>')).toBeUndefined();
    expect(resolvePublishedRichText('<b>plain</b>')).toBe('<b>plain</b>');
  });
});

describe('readComposerPublishPayload', () => {
  it('returns fallback text when the editor is plain', () => {
    const editor = document.createElement('div');
    editor.innerHTML = 'Hello #torq';
    expect(readComposerPublishPayload(editor, 'Hello #torq')).toEqual({
      text: 'Hello #torq',
    });
  });

  it('returns sanitized HTML and readable plain text when formatted', () => {
    const editor = document.createElement('div');
    editor.innerHTML = '<b>Hello</b>';
    expect(readComposerPublishPayload(editor, 'Hello')).toEqual({
      text: 'Hello',
      richText: '<b>Hello</b>',
    });
  });
});

describe('removeTextFromEditor', () => {
  it('removes a URL without flattening other tags', () => {
    const editor = document.createElement('div');
    editor.innerHTML = '<b>See</b> qortal://APP/Q-Tube/video/a/b now';
    expect(removeTextFromEditor(editor, 'qortal://APP/Q-Tube/video/a/b')).toBe(
      true
    );
    expect(editor.innerHTML).toContain('<b>See</b>');
    expect(editor.innerHTML).not.toContain('qortal://');
  });
});

describe('replaceMentionQueryAtCursor', () => {
  it('replaces the typed query inside formatted text', () => {
    const editor = document.createElement('div');
    editor.innerHTML = '<b>Hi @al</b>';
    document.body.appendChild(editor);
    const text = editor.querySelector('b')?.firstChild as Text;
    const range = document.createRange();
    range.setStart(text, text.length);
    range.collapse(true);
    const selection = window.getSelection()!;
    selection.removeAllRanges();
    selection.addRange(range);

    expect(replaceMentionQueryAtCursor(editor, 'alice')).toBe(true);
    expect(editor.textContent).toBe('Hi @alice ');
    expect(editor.querySelector('.mention')?.textContent).toBe('@alice');
    expect(editor.querySelector('b')).not.toBeNull();
    editor.remove();
  });

  it('stops the name search once a chosen mention is followed by more words', () => {
    const editor = document.createElement('div');
    editor.innerHTML = '<span class="mention">@alice</span> hello there';
    document.body.appendChild(editor);
    const tail = editor.lastChild as Text;
    const range = document.createRange();
    range.setStart(tail, tail.textContent?.length || 0);
    range.collapse(true);
    const selection = window.getSelection()!;
    selection.removeAllRanges();
    selection.addRange(range);

    expect(mentionQueryAtCaret(editor)).toBeNull();

    tail.textContent = ' @bo';
    range.setStart(tail, tail.textContent.length);
    range.collapse(true);
    selection.removeAllRanges();
    selection.addRange(range);
    expect(mentionQueryAtCaret(editor)).toBe('bo');
    editor.remove();
  });
});

function editorWithCaret(html: string, node: () => Node, offset: number) {
  const editor = document.createElement('div');
  editor.innerHTML = html;
  document.body.appendChild(editor);
  const range = document.createRange();
  range.setStart(node.call(editor), offset);
  range.collapse(true);
  const selection = window.getSelection()!;
  selection.removeAllRanges();
  selection.addRange(range);
  return editor;
}

describe('an @ put in front of a word already written', () => {
  it('looks up the whole word', () => {
    const editor = editorWithCaret(
      'Is anyone still using @Q-Blog ?',
      function (this: HTMLElement) {
        return this.firstChild!;
      },
      'Is anyone still using @'.length
    );
    expect(mentionQueryAtCaret(editor)).toBe('Q-Blog');
    editor.remove();
  });

  it('puts the pick in place of the word, with no second space', () => {
    const editor = editorWithCaret(
      'Is anyone still using @Q-Blog ?',
      function (this: HTMLElement) {
        return this.firstChild!;
      },
      'Is anyone still using @'.length
    );
    expect(replaceMentionQueryAtCursor(editor, 'Q-Blog')).toBe(true);
    expect(editor.textContent).toBe('Is anyone still using @Q-Blog ?');
    expect(editor.querySelector('.mention')?.textContent).toBe('@Q-Blog');
    // The caret is after the space, before the "?".
    const caret = window.getSelection()!.getRangeAt(0);
    expect(caret.startContainer.textContent).toBe(' ?');
    expect(caret.startOffset).toBe(1);
    editor.remove();
  });

  it('adds the space when the word ends the text', () => {
    const editor = editorWithCaret(
      'hi @alic',
      function (this: HTMLElement) {
        return this.firstChild!;
      },
      'hi @'.length
    );
    expect(mentionQueryAtCaret(editor)).toBe('alic');
    expect(replaceMentionQueryAtCursor(editor, 'alice')).toBe(true);
    expect(editor.textContent).toBe('hi @alice ');
    editor.remove();
  });

  it('never takes in a chosen name that follows', () => {
    const editor = editorWithCaret(
      'hi @<span class="mention" contenteditable="false">@bob</span>',
      function (this: HTMLElement) {
        return this.firstChild!;
      },
      'hi @'.length
    );
    expect(mentionQueryAtCaret(editor)).toBe('');
    editor.remove();
  });
});

describe('hashtagQueryAtCaret and replaceHashtagAtCaret', () => {
  it('reads and swaps the word a # was put in front of', () => {
    const editor = editorWithCaret(
      'I like #bitcoin today',
      function (this: HTMLElement) {
        return this.firstChild!;
      },
      'I like #'.length
    );
    expect(hashtagQueryAtCaret(editor)).toBe('bitcoin');
    expect(replaceHashtagAtCaret(editor, '#bitcoinmining')).toBe(true);
    expect(editor.textContent).toBe('I like #bitcoinmining today');
    // One text node again, and the caret after the space.
    expect(editor.childNodes).toHaveLength(1);
    expect(window.getSelection()!.getRangeAt(0).startOffset).toBe(
      'I like #bitcoinmining '.length
    );
    expect(hashtagQueryAtCaret(editor)).toBeNull();
    editor.remove();
  });

  it('swaps a highlighted tag whole, and adds a space at the end', () => {
    const editor = editorWithCaret(
      'see <span class="hashtag">#tor</span>',
      function (this: HTMLElement) {
        return this.querySelector('.hashtag')!.firstChild!;
      },
      4
    );
    expect(hashtagQueryAtCaret(editor)).toBe('tor');
    expect(replaceHashtagAtCaret(editor, '#torq')).toBe(true);
    expect(editor.textContent).toBe('see #torq ');
    expect(editor.querySelector('.hashtag')).toBeNull();
    editor.remove();
  });

  it('is no tag after the tag is finished', () => {
    const editor = editorWithCaret(
      '#torq next',
      function (this: HTMLElement) {
        return this.firstChild!;
      },
      '#torq next'.length
    );
    expect(hashtagQueryAtCaret(editor)).toBeNull();
    expect(replaceHashtagAtCaret(editor, '#torq')).toBe(false);
    editor.remove();
  });
});

describe('highlightCompletedHashtags', () => {
  it('highlights a finished hashtag and the one at the caret', () => {
    const editor = document.createElement('div');
    editor.textContent = 'see #torq next #ta';
    document.body.appendChild(editor);
    const text = editor.firstChild as Text;
    const range = document.createRange();
    range.setStart(text, text.textContent?.length || 0);
    range.collapse(true);
    const selection = window.getSelection()!;
    selection.removeAllRanges();
    selection.addRange(range);

    highlightCompletedHashtags(editor);

    const tags = [...editor.querySelectorAll('.hashtag')].map(
      (el) => el.textContent
    );
    expect(tags).toEqual(['#torq', '#ta']);
    expect(editor.textContent).toBe('see #torq next #ta');
    editor.remove();
  });

  it('keeps the next word outside a hashtag after a space', () => {
    const editor = document.createElement('div');
    const span = document.createElement('span');
    span.className = 'hashtag';
    span.textContent = '#torq ';
    editor.appendChild(span);
    document.body.appendChild(editor);
    const range = document.createRange();
    range.setStart(span.firstChild as Text, span.textContent.length);
    range.collapse(true);
    const selection = window.getSelection()!;
    selection.removeAllRanges();
    selection.addRange(range);

    highlightCompletedHashtags(editor);

    expect(editor.querySelector('.hashtag')?.textContent).toBe('#torq');
    expect(editor.textContent).toBe('#torq ');
    const caret = selection.getRangeAt(0);
    expect(caret.startContainer).not.toBe(editor.querySelector('.hashtag'));
    expect(caret.startContainer.parentElement).not.toBe(
      editor.querySelector('.hashtag')
    );
    editor.remove();
  });
});

describe('list helpers', () => {
  it('marks the nearest unordered list and detects a caret in an item', () => {
    const root = document.createElement('div');
    root.innerHTML = '<ul><li>Item</li></ul>';
    document.body.appendChild(root);
    const text = root.querySelector('li')?.firstChild as Text;
    const range = document.createRange();
    range.setStart(text, 2);
    range.collapse(true);
    const selection = window.getSelection()!;
    selection.removeAllRanges();
    selection.addRange(range);

    expect(selectionIsInListItem()).toBe(true);
    markNearestList(root, 'dash');
    expect(root.querySelector('ul')?.getAttribute('data-list')).toBe('dash');
    expect(getEditorFormatState(root).dash).toBe(true);
    root.remove();
  });

  it('lifts the caret out of italic so a paragraph gap can be inserted', () => {
    const root = document.createElement('div');
    root.innerHTML = '<i>Hello</i>';
    document.body.appendChild(root);
    const text = root.querySelector('i')?.firstChild as Text;
    const range = document.createRange();
    range.setStart(text, text.length);
    range.collapse(true);
    const selection = window.getSelection()!;
    selection.removeAllRanges();
    selection.addRange(range);

    expect(splitOutOfInlineFormats(root)).toBe(true);
    const after = document.createTextNode('\n\n');
    selection.getRangeAt(0).insertNode(after);
    expect(root.innerHTML).toBe('<i>Hello</i>\n\n');
    root.remove();
  });

  it('unwraps a dash list when backspacing at the start of the item', () => {
    const root = document.createElement('div');
    root.innerHTML = '<ul data-list="dash"><li>Item</li></ul>';
    document.body.appendChild(root);
    const text = root.querySelector('li')?.firstChild as Text;
    const range = document.createRange();
    range.setStart(text, 0);
    range.collapse(true);
    const selection = window.getSelection()!;
    selection.removeAllRanges();
    selection.addRange(range);

    expect(caretIsAtStartOfListItem(root)).toBe(true);
    expect(unwrapListItemAtCaret(root)).toBe(true);
    expect(root.querySelector('ul')).toBeNull();
    expect(root.textContent).toBe('Item');
    root.remove();
  });

  it('unwraps numbered and bullet items the same way', () => {
    for (const html of [
      '<ol><li>One</li></ol>',
      '<ul data-list="disc"><li>Dot</li></ul>',
    ]) {
      const root = document.createElement('div');
      root.innerHTML = html;
      document.body.appendChild(root);
      const text = root.querySelector('li')?.firstChild as Text;
      const range = document.createRange();
      range.setStart(text, 0);
      range.collapse(true);
      const selection = window.getSelection()!;
      selection.removeAllRanges();
      selection.addRange(range);
      expect(unwrapListItemAtCaret(root)).toBe(true);
      expect(root.querySelector('ul, ol')).toBeNull();
      root.remove();
    }
  });

  it('adds a new list item on Enter and keeps dash styling', () => {
    const root = document.createElement('div');
    root.innerHTML = '<ul data-list="dash"><li>First</li></ul>';
    document.body.appendChild(root);
    const text = root.querySelector('li')?.firstChild as Text;
    const range = document.createRange();
    range.setStart(text, text.length);
    range.collapse(true);
    const selection = window.getSelection()!;
    selection.removeAllRanges();
    selection.addRange(range);

    expect(insertNewListItem(root)).toBe(true);
    expect(root.querySelectorAll('li')).toHaveLength(2);
    expect(root.querySelector('ul')?.getAttribute('data-list')).toBe('dash');
    root.remove();
  });

  it('sanitizes the same HTML once, however many helpers ask', () => {
    const html = '<b>Kept</b> <span style="font-weight:700">once</span>';
    const first = sanitizePostRichText(html);
    const setter = vi.spyOn(Element.prototype, 'innerHTML', 'set');
    expect(sanitizePostRichText(html)).toBe(first);
    expect(hasRichFormatting(html)).toBe(true);
    expect(setter).not.toHaveBeenCalled();
    setter.mockRestore();
    expect(sanitizePostRichText('')).toBe('');
  });
});
