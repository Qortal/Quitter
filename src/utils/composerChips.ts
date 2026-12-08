import {
  fetchWidgetTitle,
  inlineAppLink,
  type MentionService,
} from './appMentions';
import { elementToPlainText } from './contentEditableText';
import { qortalAvatarUrl } from './mentionSearch';
import { isAvatarMissing } from './missingAvatars';
import { fetchQortalAppMetadata } from './qortalAppMetadata';

/**
 * @names and app links in the post box, drawn as they will be in the post:
 * the person's picture before their name, the app's icon and title in a
 * pill. Each is one locked piece (contenteditable=false), so Backspace takes
 * it whole. The text that is published (`@{Simon James}`, `qortal://…`)
 * stays inside it, hidden, so the post box's text is the same as before;
 * the picture and the shown name are drawn by CSS from its data attributes.
 *
 * No <img> is used: the post box turns any image in it into an attachment.
 */

export const CHIP_TEXT_CLASS = 'chip-text';

const CHIP_SELECTOR =
  '.mention[contenteditable="false"], .app-mention[contenteditable="false"]';

type ChipParts = {
  className: 'mention' | 'app-mention';
  text: string;
  label: string;
  picture: string;
  initial: string;
  attributes: Record<string, string>;
};

function mentionName(text: string): string {
  return text.startsWith('@{') && text.endsWith('}')
    ? text.slice(2, -1)
    : text.replace(/^@/, '');
}

function personChip(text: string): ChipParts {
  const name = mentionName(text);
  return {
    className: 'mention',
    text,
    // The picture stands in for the @, as in the post.
    label: name,
    picture: qortalAvatarUrl(name),
    initial: name[0]?.toUpperCase() || '@',
    attributes: { 'data-name': name },
  };
}

function appChip(text: string, title?: string): ChipParts | null {
  const app = inlineAppLink(text);
  if (!app || app.trail) return null;
  return {
    className: 'app-mention',
    text,
    label: title || app.name,
    picture: qortalAvatarUrl(app.name),
    initial: app.name[0]?.toUpperCase() || '?',
    attributes: {
      'data-name': app.name,
      'data-service': app.service,
      ...(app.identifier ? { 'data-identifier': app.identifier } : {}),
      ...(title ? {} : { 'data-title-pending': '' }),
    },
  };
}

function cssUrl(url: string) {
  return `url("${url.replace(/["\\]/g, '\\$&')}")`;
}

function escapeHtml(value: string) {
  return value
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

/** A locked @name or app piece for the post box, as an element. */
export function createComposerChip(
  text: string,
  options: { app?: boolean; title?: string } = {}
): HTMLSpanElement {
  const parts = options.app ? appChip(text, options.title) : personChip(text);
  const chip = document.createElement('span');
  if (!parts) {
    chip.className = 'app-mention';
    chip.textContent = text;
    return chip;
  }
  chip.className = parts.className;
  chip.setAttribute('contenteditable', 'false');
  chip.setAttribute('data-label', parts.label);
  chip.setAttribute('data-initial', parts.initial);
  chip.style.setProperty('--chip-pic', cssUrl(parts.picture));
  for (const [key, value] of Object.entries(parts.attributes)) {
    chip.setAttribute(key, value);
  }
  const hidden = document.createElement('span');
  hidden.className = CHIP_TEXT_CLASS;
  hidden.textContent = text;
  chip.appendChild(hidden);
  return chip;
}

/**
 * The same piece as HTML, for text the post box is filled with. `text` is
 * already HTML-escaped, as the highlighter has it.
 */
export function composerChipHtml(
  escapedText: string,
  options: { app?: boolean } = {}
): string {
  const text = escapedText
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&amp;/g, '&');
  const parts = options.app ? appChip(text) : personChip(text);
  if (!parts) return escapedText;
  const attributes = Object.entries(parts.attributes)
    .map(([key, value]) => ` ${key}="${escapeHtml(value)}"`)
    .join('');
  return (
    `<span class="${parts.className}" contenteditable="false"` +
    ` data-label="${escapeHtml(parts.label)}"` +
    ` data-initial="${escapeHtml(parts.initial)}"` +
    ` style="--chip-pic: ${escapeHtml(cssUrl(parts.picture))}"${attributes}>` +
    `<span class="${CHIP_TEXT_CLASS}">${escapedText}</span></span>`
  );
}

/** The locked piece `node` sits in, if any. */
export function lockedChipOf(node: Node | null): HTMLElement | null {
  const el =
    node?.nodeType === Node.ELEMENT_NODE
      ? (node as Element)
      : node?.parentElement || null;
  const chip = el?.closest('.mention, .app-mention');
  return chip instanceof HTMLElement &&
    chip.getAttribute('contenteditable') === 'false'
    ? chip
    : null;
}

const pictureLoads = new Map<string, Promise<boolean>>();

function pictureLoaded(url: string): Promise<boolean> {
  let pending = pictureLoads.get(url);
  if (!pending) {
    pending = new Promise<boolean>((resolve) => {
      const probe = new Image();
      probe.onload = () => resolve(true);
      probe.onerror = () => resolve(false);
      probe.src = url;
    });
    pictureLoads.set(url, pending);
  }
  return pending;
}

/**
 * Fill in what the pieces in `root` can only learn later: an app's
 * published title, and whether the person or app has a picture (if not,
 * their first letter shows instead). Only attributes change, so text being
 * typed is never disturbed.
 */
export function decorateComposerChips(root: HTMLElement | null) {
  if (!root) return;
  const chips = root.querySelectorAll<HTMLElement>(CHIP_SELECTOR);
  chips.forEach((chip) => {
    const name = chip.getAttribute('data-name') || '';
    if (!name) return;
    if (!chip.hasAttribute('data-pic-checked')) {
      chip.setAttribute('data-pic-checked', '');
      if (isAvatarMissing(name)) {
        chip.setAttribute('data-no-pic', '');
      } else {
        void pictureLoaded(qortalAvatarUrl(name)).then((loaded) => {
          if (!loaded) chip.setAttribute('data-no-pic', '');
        });
      }
    }
    if (chip.hasAttribute('data-title-pending')) {
      chip.removeAttribute('data-title-pending');
      const service = chip.getAttribute('data-service') as MentionService;
      const identifier = chip.getAttribute('data-identifier') || '';
      const lookup =
        service === 'WIDGET'
          ? fetchWidgetTitle(name, identifier)
          : fetchQortalAppMetadata(service, name).then(
              (metadata) => metadata?.title || null
            );
      void lookup
        .then((title) => {
          if (title) chip.setAttribute('data-label', title);
        })
        .catch(() => undefined);
    }
  });
}

function selectionIn(field: HTMLElement): Range | null {
  const selection = window.getSelection();
  if (!selection?.rangeCount || selection.isCollapsed) return null;
  const range = selection.getRangeAt(0);
  return field.contains(range.commonAncestorContainer) ? range : null;
}

/**
 * Marks the pieces a selection covers (`data-in-selection`), so they show
 * selected: their name is drawn, and a browser never highlights drawn text.
 */
export function markSelectedChips(field: HTMLElement) {
  const range = selectionIn(field);
  field.querySelectorAll<HTMLElement>(CHIP_SELECTOR).forEach((chip) => {
    const inside = Boolean(range?.intersectsNode(chip));
    if (inside) chip.setAttribute('data-in-selection', '');
    else chip.removeAttribute('data-in-selection');
  });
}

/**
 * The selected text with each piece's real text in it (`@{Simon James}`,
 * the app's link), for copying; null when the selection holds no piece, so
 * the browser copies as usual.
 */
export function selectedPlainText(field: HTMLElement): string | null {
  const range = selectionIn(field);
  if (!range) return null;
  const holder = document.createElement('div');
  holder.appendChild(range.cloneContents());
  if (!holder.querySelector(CHIP_SELECTOR)) return null;
  return elementToPlainText(holder);
}

export function clearComposerChipCache() {
  pictureLoads.clear();
}
