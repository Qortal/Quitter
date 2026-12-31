import { describe, expect, it } from 'vitest';
import {
  inlineText,
  parseInline,
  parseMarkdown,
  splitTableRow,
  type MdBlock,
} from '../../utils/miniMarkdown';
import overview from '../../../docs/torq-standard.md?raw';
import comments from '../../../docs/torq-standard-comments.md?raw';
import embeds from '../../../docs/torq-standard-embeds.md?raw';

const kinds = (blocks: MdBlock[]) => blocks.map((block) => block.type);

describe('blocks', () => {
  it('reads headings, paragraphs and rules', () => {
    expect(
      parseMarkdown('# Title\n\nOne line\nand the next.\n\n---\n## Part')
    ).toEqual([
      { type: 'heading', level: 1, text: 'Title' },
      { type: 'paragraph', text: 'One line and the next.' },
      { type: 'rule' },
      { type: 'heading', level: 2, text: 'Part' },
    ]);
  });

  it('keeps fenced code as it is, with its language', () => {
    expect(
      parseMarkdown('Before\n```js\nconst a = 1;\n\n  b();\n```\nAfter')
    ).toEqual([
      { type: 'paragraph', text: 'Before' },
      { type: 'code', lang: 'js', text: 'const a = 1;\n\n  b();' },
      { type: 'paragraph', text: 'After' },
    ]);
  });

  it('reads tables, with bars inside code kept in their cell', () => {
    const [table] = parseMarkdown(
      '| Field | Value |\n|---|---|\n| `a|b` | one \\| two |\n| c | d |'
    );
    expect(table).toEqual({
      type: 'table',
      header: ['Field', 'Value'],
      rows: [
        ['`a|b`', 'one | two'],
        ['c', 'd'],
      ],
    });
    expect(splitTableRow('| x |')).toEqual(['x']);
  });

  it('reads lists with continuation lines, code and checkboxes', () => {
    const blocks = parseMarkdown(
      [
        '1. First step,',
        '   still the first.',
        '',
        '   ```js',
        '   run();',
        '   ```',
        '',
        '2. Second step.',
        '',
        '- [ ] to do,',
        '      still to do',
        '- [x] done',
      ].join('\n')
    );
    expect(kinds(blocks)).toEqual(['list', 'list']);
    const [steps, checks] = blocks as Array<Extract<MdBlock, { type: 'list' }>>;
    expect(steps.ordered).toBe(true);
    expect(steps.items).toHaveLength(2);
    expect(steps.items[0].blocks).toEqual([
      { type: 'paragraph', text: 'First step, still the first.' },
      { type: 'code', lang: 'js', text: 'run();' },
    ]);
    expect(checks.items.map((item) => item.checked)).toEqual([false, true]);
    expect(checks.items[0].blocks).toEqual([
      { type: 'paragraph', text: 'to do, still to do' },
    ]);
  });

  it('starts an ordered list at its first number', () => {
    const [list] = parseMarkdown('3. three\n4. four');
    expect(list).toMatchObject({ type: 'list', start: 3 });
  });

  it('nests a list inside an item', () => {
    const [list] = parseMarkdown('- outer\n  - inner one\n  - inner two');
    const outer = list as Extract<MdBlock, { type: 'list' }>;
    expect(outer.items).toHaveLength(1);
    expect(kinds(outer.items[0].blocks)).toEqual(['paragraph', 'list']);
  });

  it('reads quotes', () => {
    expect(parseMarkdown('> Said\n> twice')).toEqual([
      {
        type: 'quote',
        blocks: [{ type: 'paragraph', text: 'Said twice' }],
      },
    ]);
  });
});

describe('inline', () => {
  it('reads code, bold and links', () => {
    expect(
      parseInline('Use `a*b` with **bold `x`** and [the spec](spec.md).')
    ).toEqual([
      { type: 'text', text: 'Use ' },
      { type: 'code', text: 'a*b' },
      { type: 'text', text: ' with ' },
      {
        type: 'strong',
        children: [
          { type: 'text', text: 'bold ' },
          { type: 'code', text: 'x' },
        ],
      },
      { type: 'text', text: ' and ' },
      {
        type: 'link',
        href: 'spec.md',
        children: [{ type: 'text', text: 'the spec' }],
      },
      { type: 'text', text: '.' },
    ]);
  });

  it('leaves unclosed marks as text', () => {
    expect(inlineText(parseInline('a `b and **c'))).toBe('a `b and **c');
    expect(inlineText(parseInline('2 \\* 3'))).toBe('2 * 3');
  });
});

describe('the Torq Standard pages', () => {
  it('reads every page without losing a table cell or a code block', () => {
    for (const page of [overview, comments, embeds]) {
      const blocks = parseMarkdown(page);
      const fences = (page.match(/^\s*```/gm) || []).length / 2;
      const code: string[] = [];
      const walk = (list: MdBlock[]) => {
        for (const block of list) {
          if (block.type === 'code') code.push(block.text);
          if (block.type === 'list') {
            for (const item of block.items) walk(item.blocks);
          }
          if (block.type === 'quote') walk(block.blocks);
          if (block.type === 'table') {
            for (const row of block.rows) {
              expect(row).toHaveLength(block.header.length);
            }
          }
        }
      };
      walk(blocks);
      expect(code).toHaveLength(fences);
    }
  });

  it('keeps the overview’s quick start as numbered steps with their code', () => {
    const blocks = parseMarkdown(overview);
    const steps = blocks.find(
      (block): block is Extract<MdBlock, { type: 'list' }> =>
        block.type === 'list' && block.ordered
    );
    expect(steps?.items).toHaveLength(4);
    expect(steps?.items[2].blocks.some((b) => b.type === 'code')).toBe(true);
  });
});
