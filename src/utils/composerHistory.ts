/**
 * The post composer's own undo and redo.
 *
 * The browser's undo only knows the edits it made itself. The composer
 * rewrites its fields on Enter, paste, hashtags, @names and cards, so Ctrl+Z
 * there did nothing, or undid the wrong thing and left stray blank lines.
 * This keeps each state of the writing instead, and puts one back whole.
 */

/** Where the caret was: a field, and a place in its plain text. */
export interface HistoryCaret<F> {
  field: F;
  offset: number;
}

/**
 * What an edit was. Typing runs into one step and so does deleting; any
 * other edit is a step of its own. `settle` is a change nobody made just
 * then (hashtags lighting up, a link turning into its card), which belongs
 * to the step before it.
 */
export type EditKind = 'insert' | 'delete' | 'other' | 'settle';

export interface HistoryPlace<S, F> {
  state: S;
  caret: HistoryCaret<F> | null;
}

interface Entry<S, F> {
  state: S;
  key: string;
  /** The caret just after this edit. */
  caret: HistoryCaret<F> | null;
  /** Where the caret went before the next edit: undo comes back to here. */
  resume: HistoryCaret<F> | null;
}

export interface EditHistoryOptions {
  /** Steps kept; the oldest go first. */
  limit?: number;
  /** A pause this long in typing starts a new step. */
  groupMs?: number;
}

const sameCaret = <F>(
  a: HistoryCaret<F> | null,
  b: HistoryCaret<F> | null
): boolean =>
  a === b || (!!a && !!b && a.field === b.field && a.offset === b.offset);

/** Classifies a beforeinput `inputType` for running typing together. */
export function editKindOfInput(inputType: string): EditKind {
  if (inputType === 'insertText' || inputType === 'insertCompositionText') {
    return 'insert';
  }
  if (inputType.startsWith('delete')) return 'delete';
  return 'other';
}

export class EditHistory<S, F> {
  private entries: Entry<S, F>[] = [];
  private index = -1;
  /** The typing or deleting run the newest step is part of. */
  private run: { kind: EditKind; at: number } | null = null;
  private readonly limit: number;
  private readonly groupMs: number;

  constructor(
    private readonly keyOf: (state: S) => string,
    options: EditHistoryOptions = {}
  ) {
    this.limit = options.limit ?? 100;
    this.groupMs = options.groupMs ?? 1000;
  }

  /** True once there is a state to undo back to. */
  get started(): boolean {
    return this.index >= 0;
  }

  get canUndo(): boolean {
    return this.index > 0;
  }

  get canRedo(): boolean {
    return this.index >= 0 && this.index < this.entries.length - 1;
  }

  /** Begins from `state`: nothing before it can be undone. */
  start(state: S, caret: HistoryCaret<F> | null): void {
    this.entries = [{ state, key: this.keyOf(state), caret, resume: null }];
    this.index = 0;
    this.run = null;
  }

  clear(): void {
    this.entries = [];
    this.index = -1;
    this.run = null;
  }

  /**
   * The caret as an edit is about to happen. Undoing back to the step it
   * belongs to puts the caret there, and a caret that moved since the last
   * edit ends the typing run.
   */
  noteCaret(caret: HistoryCaret<F> | null): void {
    const entry = this.entries[this.index];
    if (!entry || !caret) return;
    entry.resume = caret;
    if (!sameCaret(caret, entry.caret)) this.run = null;
  }

  /** Keeps the state an edit left. Returns false when nothing changed. */
  record(
    state: S,
    caret: HistoryCaret<F> | null,
    kind: EditKind,
    now = Date.now()
  ): boolean {
    const top = this.entries[this.index];
    if (!top) return false;
    const key = this.keyOf(state);
    if (key === top.key) return false;

    if (kind === 'settle') {
      top.state = state;
      top.key = key;
      if (caret) top.caret = caret;
      return true;
    }

    // A new edit drops what could have been redone.
    this.entries.length = this.index + 1;
    const joins =
      kind !== 'other' &&
      this.index > 0 &&
      this.run?.kind === kind &&
      now - this.run.at <= this.groupMs;
    if (joins) {
      top.state = state;
      top.key = key;
      top.caret = caret;
      top.resume = null;
    } else {
      this.entries.push({ state, key, caret, resume: null });
      this.index += 1;
      if (this.entries.length > this.limit + 1) {
        this.entries.shift();
        this.index -= 1;
      }
    }
    this.run = { kind, at: now };
    return true;
  }

  /** The state before the newest step, with the caret where that edit began. */
  undo(): HistoryPlace<S, F> | null {
    if (!this.canUndo) return null;
    this.index -= 1;
    this.run = null;
    const entry = this.entries[this.index];
    return { state: entry.state, caret: entry.resume ?? entry.caret };
  }

  /** The step undone last, with the caret where that edit left it. */
  redo(): HistoryPlace<S, F> | null {
    if (!this.canRedo) return null;
    this.index += 1;
    this.run = null;
    const entry = this.entries[this.index];
    return { state: entry.state, caret: entry.caret };
  }
}

/** Ctrl or Cmd with a letter, on any keyboard layout. */
function shortcutLetter(event: KeyboardEvent): string | null {
  if (event.altKey || !(event.ctrlKey || event.metaKey)) return null;
  const key = event.key.toLowerCase();
  if (/^[a-z]$/.test(key)) return key;
  // A layout without Latin letters (Cyrillic, Greek…): go by the key's place.
  const match = /^Key([A-Z])$/.exec(event.code);
  return match ? match[1].toLowerCase() : null;
}

/** Ctrl+Z / Cmd+Z undoes; Ctrl+Shift+Z, Cmd+Shift+Z and Ctrl+Y redo. */
export function matchHistoryShortcut(
  event: KeyboardEvent
): 'undo' | 'redo' | null {
  if (event.isComposing) return null;
  const letter = shortcutLetter(event);
  if (letter === 'z') return event.shiftKey ? 'redo' : 'undo';
  if (letter === 'y' && !event.shiftKey) return 'redo';
  return null;
}
