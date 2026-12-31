/**
 * The Torq Standard pages, as they are in docs/. Settings shows them, and
 * copies them for builders and their agents, so the app and the repository
 * never tell two stories. This module loads with the window, not with Torq.
 */
import overview from '../../../docs/torq-standard.md?raw';
import comments from '../../../docs/torq-standard-comments.md?raw';
import embeds from '../../../docs/torq-standard-embeds.md?raw';
import commentsCode from '../../../docs/torq-standard-comments.mjs?raw';
import embedsCode from '../../../docs/torq-standard-embeds.mjs?raw';

export interface StandardFile {
  /** The file name, as the pages link to it and an app should save it. */
  file: string;
  /** The tab, or the code file's heading. */
  label: string;
  text: string;
  /** Set for code: the language of its fence. */
  lang?: string;
}

export const STANDARD_PAGES: StandardFile[] = [
  { file: 'torq-standard.md', label: 'Overview', text: overview },
  { file: 'torq-standard-comments.md', label: 'Comments', text: comments },
  { file: 'torq-standard-embeds.md', label: 'Embeds', text: embeds },
];

export const STANDARD_CODE: StandardFile[] = [
  {
    file: 'torq-standard-comments.mjs',
    label: 'Comments helpers',
    text: commentsCode,
    lang: 'js',
  },
  {
    file: 'torq-standard-embeds.mjs',
    label: 'Embeds helpers',
    text: embedsCode,
    lang: 'js',
  },
];

/** A fence longer than any run of backticks in the text, so it can't end early. */
function fenceFor(text: string): string {
  const longest = Math.max(
    0,
    ...(text.match(/`+/g) || []).map((run) => run.length)
  );
  return '`'.repeat(Math.max(3, longest + 1));
}

/** One file as Markdown: a page as it is, code inside a fence. */
export function fileAsMarkdown(file: StandardFile): string {
  const text = file.text.trimEnd();
  if (!file.lang) return text;
  const fence = fenceFor(text);
  return `${fence}${file.lang}\n${text}\n${fence}`;
}

/**
 * Everything an agent needs, as one Markdown text: what to do, the
 * three pages and the two reference modules, each under its file name.
 */
export function agentBrief(): string {
  const files = [...STANDARD_PAGES, ...STANDARD_CODE];
  const intro = [
    '# Torq Standard: brief for agents',
    '',
    'Task: add Torq Standard support to this Qortal Q-App or website:',
    'Comments (tqc1), so its comment sections work with Torq and other apps,',
    'and Embeds (tqe1), so its links show as cards in Torq.',
    '',
    `Below are ${files.length} files, each after a "File:" line:`,
    ...files.map((file) => `- ${file.file}: ${file.label}`),
    '',
    'Save the two .mjs files in the project unchanged, check them against the',
    'test vectors in torq-standard-comments.md section 16, then follow',
    'torq-standard.md and the checklists at the end of both specs.',
  ].join('\n');
  const body = files
    .map((file) => `File: ${file.file}\n\n${fileAsMarkdown(file)}`)
    .join('\n\n---\n\n');
  return `${intro}\n\n---\n\n${body}\n`;
}
