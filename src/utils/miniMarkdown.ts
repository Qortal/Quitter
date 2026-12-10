/**
 * A small Markdown reader for Torq's own documents (the Torq Standard pages
 * in Settings). It knows what those pages use: headings, paragraphs, lists
 * with nested blocks and checkboxes, tables, fenced code, quotes, rules,
 * and inline code, bold and links. It builds a tree, never HTML, so the
 * pages are drawn as React elements.
 */

export type MdInline =
  | { type: 'text'; text: string }
  | { type: 'code'; text: string }
  | { type: 'strong'; children: MdInline[] }
  | { type: 'link'; href: string; children: MdInline[] };

export interface MdListItem {
  /** null: a plain item; false or true: a checklist box, empty or ticked. */
  checked: boolean | null;
  blocks: MdBlock[];
}

export type MdBlock =
  | { type: 'heading'; level: number; text: string }
  | { type: 'paragraph'; text: string }
  | { type: 'code'; lang: string; text: string }
  | { type: 'list'; ordered: boolean; start: number; items: MdListItem[] }
  | { type: 'table'; header: string[]; rows: string[][] }
  | { type: 'quote'; blocks: MdBlock[] }
  | { type: 'rule' };

const FENCE = /^( *)(`{3,}|~{3,})\s*([\w+#.-]*)\s*$/;
const HEADING = /^ {0,3}(#{1,6})\s+(.*?)\s*#*\s*$/;
const LIST_ITEM = /^( *)([-*+]|\d{1,9}[.)])( +)(.*)$/;
const RULE = /^ {0,3}([-*_])( *\1){2,}\s*$/;
const TABLE_RULE = /^\s*\|?\s*:?-{2,}:?\s*(\|\s*:?-{2,}:?\s*)*\|?\s*$/;
const QUOTE = /^ {0,3}> ?(.*)$/;

const indentOf = (line: string) => /^ */.exec(line)?.[0].length ?? 0;
const isBlank = (line: string) => line.trim() === '';

function startsTable(lines: string[], i: number): boolean {
  return (
    /^\s*\|/.test(lines[i]) &&
    i + 1 < lines.length &&
    TABLE_RULE.test(lines[i + 1])
  );
}

/** A line that ends a paragraph because a block of another kind starts. */
function startsBlock(lines: string[], i: number): boolean {
  const line = lines[i];
  return (
    FENCE.test(line) ||
    HEADING.test(line) ||
    RULE.test(line) ||
    QUOTE.test(line) ||
    LIST_ITEM.test(line) ||
    startsTable(lines, i)
  );
}

/** Table cells, split at `|` outside inline code; `\|` stays a bar. */
export function splitTableRow(line: string): string[] {
  let row = line.trim();
  if (row.startsWith('|')) row = row.slice(1);
  if (row.endsWith('|') && !row.endsWith('\\|')) row = row.slice(0, -1);
  const cells: string[] = [];
  let cell = '';
  let inCode = 0;
  for (let i = 0; i < row.length; i += 1) {
    const ch = row[i];
    if (ch === '\\' && row[i + 1] === '|') {
      cell += '|';
      i += 1;
    } else if (ch === '`') {
      let run = 1;
      while (row[i + run] === '`') run += 1;
      inCode = inCode === run ? 0 : inCode || run;
      cell += '`'.repeat(run);
      i += run - 1;
    } else if (ch === '|' && !inCode) {
      cells.push(cell.trim());
      cell = '';
    } else {
      cell += ch;
    }
  }
  cells.push(cell.trim());
  return cells;
}

function parseList(
  lines: string[],
  start: number
): { block: MdBlock; next: number } {
  const first = LIST_ITEM.exec(lines[start])!;
  const baseIndent = first[1].length;
  const ordered = /\d/.test(first[2]);
  const items: MdListItem[] = [];
  let i = start;
  while (i < lines.length) {
    // Blank lines between two items of this list keep it going.
    let j = i;
    while (j < lines.length && isBlank(lines[j])) j += 1;
    const m = j < lines.length ? LIST_ITEM.exec(lines[j]) : null;
    if (
      !m ||
      m[1].length !== baseIndent ||
      /\d/.test(m[2]) !== ordered ||
      (j > i && items.length === 0)
    ) {
      break;
    }
    i = j;
    const contentIndent = baseIndent + m[2].length + m[3].length;
    const own: string[] = [m[4]];
    i += 1;
    let inFence = false;
    while (i < lines.length) {
      const line = lines[i];
      if (inFence) {
        own.push(line.slice(Math.min(indentOf(line), contentIndent)));
        if (FENCE.test(line)) inFence = false;
        i += 1;
        continue;
      }
      if (isBlank(line)) {
        let k = i;
        while (k < lines.length && isBlank(lines[k])) k += 1;
        if (k < lines.length && indentOf(lines[k]) >= contentIndent) {
          for (; i < k; i += 1) own.push('');
          continue;
        }
        break;
      }
      if (indentOf(line) >= contentIndent) {
        const inner = line.slice(contentIndent);
        if (FENCE.test(inner)) inFence = true;
        own.push(inner);
        i += 1;
        continue;
      }
      // A line indented less still goes on the item's paragraph.
      if (!startsBlock(lines, i) && !isBlank(own[own.length - 1] ?? '')) {
        own.push(line.trim());
        i += 1;
        continue;
      }
      break;
    }
    let checked: boolean | null = null;
    const box = /^\[( |x|X)\]\s+/.exec(own[0]);
    if (box) {
      checked = box[1] !== ' ';
      own[0] = own[0].slice(box[0].length);
    }
    items.push({ checked, blocks: parseBlocks(own) });
  }
  return {
    block: {
      type: 'list',
      ordered,
      start: ordered ? Number.parseInt(first[2], 10) || 1 : 1,
      items,
    },
    next: i,
  };
}

function parseBlocks(lines: string[]): MdBlock[] {
  const blocks: MdBlock[] = [];
  let i = 0;
  while (i < lines.length) {
    const line = lines[i];
    if (isBlank(line)) {
      i += 1;
      continue;
    }

    const fence = FENCE.exec(line);
    if (fence) {
      const indent = fence[1].length;
      const marker = fence[2];
      const body: string[] = [];
      i += 1;
      while (i < lines.length) {
        const close = FENCE.exec(lines[i]);
        if (
          close &&
          close[2][0] === marker[0] &&
          close[2].length >= marker.length &&
          !close[3]
        ) {
          i += 1;
          break;
        }
        const own = lines[i];
        body.push(own.slice(Math.min(indentOf(own), indent)));
        i += 1;
      }
      blocks.push({ type: 'code', lang: fence[3], text: body.join('\n') });
      continue;
    }

    const heading = HEADING.exec(line);
    if (heading) {
      blocks.push({
        type: 'heading',
        level: heading[1].length,
        text: heading[2],
      });
      i += 1;
      continue;
    }

    if (RULE.test(line)) {
      blocks.push({ type: 'rule' });
      i += 1;
      continue;
    }

    if (startsTable(lines, i)) {
      const header = splitTableRow(line);
      const rows: string[][] = [];
      i += 2;
      while (i < lines.length && /^\s*\|/.test(lines[i])) {
        rows.push(splitTableRow(lines[i]));
        i += 1;
      }
      blocks.push({ type: 'table', header, rows });
      continue;
    }

    if (QUOTE.test(line)) {
      const quoted: string[] = [];
      while (i < lines.length && !isBlank(lines[i])) {
        const q = QUOTE.exec(lines[i]);
        quoted.push(q ? q[1] : lines[i].trim());
        i += 1;
      }
      blocks.push({ type: 'quote', blocks: parseBlocks(quoted) });
      continue;
    }

    if (LIST_ITEM.test(line)) {
      const { block, next } = parseList(lines, i);
      blocks.push(block);
      i = next;
      continue;
    }

    const text: string[] = [line.trim()];
    i += 1;
    while (i < lines.length && !isBlank(lines[i]) && !startsBlock(lines, i)) {
      text.push(lines[i].trim());
      i += 1;
    }
    blocks.push({ type: 'paragraph', text: text.join(' ') });
  }
  return blocks;
}

export function parseMarkdown(source: string): MdBlock[] {
  return parseBlocks(
    String(source ?? '')
      .replace(/\r\n?/g, '\n')
      .split('\n')
  );
}

/** Inline code, **bold** and [links](href); everything else is text. */
export function parseInline(text: string): MdInline[] {
  const out: MdInline[] = [];
  let buffer = '';
  const flush = () => {
    if (buffer) out.push({ type: 'text', text: buffer });
    buffer = '';
  };
  let i = 0;
  while (i < text.length) {
    const ch = text[i];
    if (ch === '\\' && /[\\`*_[\]()#|>~-]/.test(text[i + 1] ?? '')) {
      buffer += text[i + 1];
      i += 2;
      continue;
    }
    if (ch === '`') {
      let run = 1;
      while (text[i + run] === '`') run += 1;
      const close = text.indexOf('`'.repeat(run), i + run);
      if (close > -1) {
        flush();
        const code = text.slice(i + run, close);
        out.push({
          type: 'code',
          text: /^ .* $/.test(code) ? code.slice(1, -1) : code,
        });
        i = close + run;
        continue;
      }
      buffer += '`'.repeat(run);
      i += run;
      continue;
    }
    if (text.startsWith('**', i)) {
      const close = text.indexOf('**', i + 2);
      if (close > i + 2) {
        flush();
        out.push({
          type: 'strong',
          children: parseInline(text.slice(i + 2, close)),
        });
        i = close + 2;
        continue;
      }
    }
    if (ch === '[') {
      const link = /^\[([^\]]+)\]\(([^)\s]+)\)/.exec(text.slice(i));
      if (link) {
        flush();
        out.push({
          type: 'link',
          href: link[2],
          children: parseInline(link[1]),
        });
        i += link[0].length;
        continue;
      }
    }
    buffer += ch;
    i += 1;
  }
  flush();
  return out;
}

/** The text of inline content, as a screen reader or a copy would read it. */
export function inlineText(nodes: MdInline[]): string {
  return nodes
    .map((node) =>
      node.type === 'text' || node.type === 'code'
        ? node.text
        : inlineText(node.children)
    )
    .join('');
}
