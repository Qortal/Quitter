/** Matches the player's own top-right control inset. */
export const VIDEO_CORNER_INSET = 10;
export const VIDEO_CORNER_SIZE = 40;
export const VIDEO_CORNER_GAP = 10;
/** Clears the 16px rounded frame so a phone does not crop the option buttons. */
export const VIDEO_COMPACT_INSET = 18;
export const VIDEO_COMPACT_SIZE = 34;
export const VIDEO_COMPACT_GAP = 8;

const TOP_CLUSTER = 'top';
const CENTER_CLUSTER = 'center';
const FULLSCREEN_CLUSTER = 'fullscreen';
const TIMELINE_CLUSTER = 'timeline';
const OVERLAY_CLUSTER = 'overlay';

/** Bottom-right corner, just above the frame edge. */
export const VIDEO_FULLSCREEN_BOTTOM = 12;
/** Leaves the corner free so the timeline does not cover the fullscreen button. */
export const VIDEO_TIMELINE_RIGHT = 56;

/**
 * How far the player's top-right buttons must sit from the edge so Save and
 * Minimize can occupy that corner without covering them.
 * Minimize stays the rightmost control.
 */
export function videoCornerReserve(
  shown: boolean,
  hasMinimize: boolean,
  size = VIDEO_CORNER_SIZE,
  inset = VIDEO_CORNER_INSET,
  gap = VIDEO_CORNER_GAP
) {
  if (!shown) return inset;
  const cluster = hasMinimize ? size * 2 + gap : size;
  return inset + cluster + gap;
}

/** Subtitles, speed, save, and minimize, sized so the whole row stays on screen. */
export function compactOptionMetrics(frameWidth: number, hasMinimize: boolean) {
  const ours = hasMinimize ? 2 : 1;
  const count = ours + 2;
  const gap = VIDEO_COMPACT_GAP;
  const inset = VIDEO_COMPACT_INSET;
  const width = frameWidth > 0 ? frameWidth : 360;
  const available = width - inset * 2 - gap * Math.max(0, count - 1);
  const size = Math.max(28, Math.min(VIDEO_COMPACT_SIZE, Math.floor(available / count)));
  return {
    size,
    gap,
    inset,
    reserve: inset + ours * size + ours * gap,
  };
}

/** Three center controls stay on one row inside a narrow portrait frame. */
export function centerControlGap(frameWidth: number) {
  const button = 56;
  const available = Math.max(0, frameWidth - 16);
  const raw = Math.floor((available - button * 3) / 2);
  return Math.max(8, Math.min(36, raw));
}

function isTopCluster(el: HTMLElement) {
  if (el.dataset.torqControlCluster === TOP_CLUSTER) return true;
  const style = getComputedStyle(el);
  return (
    style.position === 'absolute' &&
    style.display === 'flex' &&
    style.top === '10px' &&
    style.right === '10px' &&
    el.querySelector(':scope > button') !== null
  );
}

function isFullscreenCluster(el: HTMLElement) {
  if (el.dataset.torqControlCluster === FULLSCREEN_CLUSTER) return true;
  const style = getComputedStyle(el);
  return (
    style.position === 'absolute' &&
    style.bottom === '20px' &&
    style.right === '10px' &&
    el.querySelectorAll(':scope > button').length === 1
  );
}

function isCenterCluster(el: HTMLElement) {
  if (el.dataset.torqControlCluster === CENTER_CLUSTER) return true;
  const style = getComputedStyle(el);
  // top/left percentages resolve to pixels, so the centered row is the
  // transformed group that holds the rewind, play, and forward buttons.
  return (
    style.position === 'absolute' &&
    style.display === 'flex' &&
    style.transform !== 'none' &&
    el.querySelectorAll(':scope > button').length >= 3
  );
}

function isTimeline(el: HTMLElement) {
  if (el.dataset.torqControlCluster === TIMELINE_CLUSTER) return true;
  const style = getComputedStyle(el);
  return (
    style.position === 'absolute' &&
    style.bottom === '5px' &&
    style.display === 'flex' &&
    style.flexDirection === 'column'
  );
}

function isControlOverlay(el: HTMLElement) {
  if (el.dataset.torqControlCluster === OVERLAY_CLUSTER) return true;
  const style = getComputedStyle(el);
  return (
    style.position === 'absolute' &&
    style.zIndex === '1' &&
    style.top === '0px' &&
    style.left === '0px' &&
    style.right === '0px' &&
    style.bottom === '0px'
  );
}

/** How long a still pointer keeps the controls up over a fullscreen picture. */
export const VIDEO_FULLSCREEN_IDLE_MS = 2000;

// Empty either side of the slash until the player knows the length.
const VIDEO_TIME = /^\s*[\d:]*\s\/\s[\d:]*\s*$/;

/** Marks the "00:04 / 00:58" readout so fullscreen can show it larger. */
function tagVideoTime(root: HTMLElement) {
  for (const node of root.querySelectorAll('p, span')) {
    if (!(node instanceof HTMLElement)) continue;
    if (node.dataset.torqVideoTime) continue;
    if (node.childElementCount > 0) continue;
    if (VIDEO_TIME.test(node.textContent || '')) node.dataset.torqVideoTime = '1';
  }
}

// Production builds drop the icons' test ids, so the drawing identifies it.
const FULLSCREEN_ICON = 'M7 14H5v5h5';

/**
 * The player's own fullscreen button. It is only in the page while the
 * controls are up.
 */
export function findFullscreenButton(root: HTMLElement): HTMLElement | null {
  const tagged = root.querySelector(
    `[data-torq-control-cluster="${FULLSCREEN_CLUSTER}"] button`
  );
  if (tagged instanceof HTMLElement) return tagged;
  for (const path of root.querySelectorAll('path')) {
    if (!(path.getAttribute('d') || '').startsWith(FULLSCREEN_ICON)) continue;
    const button = path.closest('button');
    if (!(button instanceof HTMLElement)) continue;
    if (button.closest('[data-testid="video-corner-actions"]')) continue;
    const cluster = button.parentElement;
    if (cluster && isFullscreenCluster(cluster)) {
      cluster.dataset.torqControlCluster = FULLSCREEN_CLUSTER;
    }
    return button;
  }
  return null;
}

/** The play or pause button between rewind and forward on the small player. */
export function isCenterPlayButton(button: Element) {
  const cluster = button.parentElement;
  if (!cluster || !isCenterCluster(cluster)) return false;
  const buttons = [...cluster.querySelectorAll(':scope > button')];
  const index = buttons.indexOf(button);
  return index > 0 && index < buttons.length - 1;
}

/** The timeline is being read or dragged, so the controls should stay up. */
export function pointerHoldsControls(target: EventTarget | null, buttons = 0) {
  if (buttons !== 0) return true;
  if (!(target instanceof Element)) return false;
  return target.closest('.MuiSlider-root, [role="slider"], [role="menu"]') !== null;
}

const SUBTITLE_ICON = 'M20 4H4';
const SPEED_ICON = 'M13.05 9.79';
const UTILITY_PATCH = 'torqUtilityPatch';

function currentFullscreenElement(): Element | null {
  const doc = document as Document & { webkitFullscreenElement?: Element | null };
  return document.fullscreenElement || doc.webkitFullscreenElement || null;
}

function utilityButton(root: HTMLElement, kind: 'subtitles' | 'speed') {
  const testId = kind === 'subtitles' ? 'SubtitlesIcon' : 'SlowMotionVideoIcon';
  const pathPrefix = kind === 'subtitles' ? SUBTITLE_ICON : SPEED_ICON;
  const candidates = [
    ...root.querySelectorAll(`[data-testid="${testId}"]`),
    ...root.querySelectorAll('path'),
  ];
  for (const node of candidates) {
    if (
      node instanceof Element &&
      node.tagName.toLowerCase() === 'path' &&
      !(node.getAttribute('d') || '').startsWith(pathPrefix)
    ) {
      continue;
    }
    const button = node.closest('button');
    if (!(button instanceof HTMLButtonElement)) continue;
    if (button.closest('[data-testid="video-corner-actions"]')) continue;
    return button;
  }
  return null;
}

function patchedNodes(root: HTMLElement) {
  const nodes = [...root.querySelectorAll<HTMLElement>('[data-torq-utility-patch]')];
  if (root.dataset[UTILITY_PATCH]) nodes.push(root);
  return nodes;
}

type SavedStyle = Record<string, { value: string; priority: string }>;

function savedStyles(node: HTMLElement): SavedStyle {
  if (!node.dataset.torqUtilityProps) return {};
  try {
    return JSON.parse(node.dataset.torqUtilityProps) as SavedStyle;
  } catch {
    return {};
  }
}

function restoreUtilityPatches(root: HTMLElement) {
  for (const node of patchedNodes(root)) {
    for (const [name, saved] of Object.entries(savedStyles(node))) {
      if (!saved.value) node.style.removeProperty(name);
      else node.style.setProperty(name, saved.value, saved.priority);
    }
    delete node.dataset[UTILITY_PATCH];
    delete node.dataset.torqUtilityProps;
    delete node.dataset.torqUtilityHold;
  }
}

function patchStyle(node: HTMLElement, props: Record<string, string>) {
  const previous = savedStyles(node);
  for (const [name, value] of Object.entries(props)) {
    if (!(name in previous)) {
      previous[name] = {
        value: node.style.getPropertyValue(name),
        priority: node.style.getPropertyPriority(name),
      };
    }
    node.style.setProperty(name, value, 'important');
  }
  node.dataset[UTILITY_PATCH] = '1';
  node.dataset.torqUtilityProps = JSON.stringify(previous);
}

/**
 * Fullscreen makes a portrait clip wide enough to drop its top buttons, and the
 * corner actions cover the pair that stays. Pin subtitles and speed to that
 * corner while the picture is fullscreen.
 */
function placeFullscreenUtilityButtons(
  root: HTMLElement,
  reserveRight: number,
  utilityVisible: boolean
) {
  restoreUtilityPatches(root);
  const fullscreen = currentFullscreenElement();
  const active = Boolean(
    utilityVisible &&
      fullscreen &&
      (root.contains(fullscreen) || fullscreen.contains(root))
  );
  if (!active || !(fullscreen instanceof HTMLElement)) return;

  const buttons = [utilityButton(root, 'subtitles'), utilityButton(root, 'speed')].filter(
    (button): button is HTMLButtonElement => button instanceof HTMLButtonElement
  );
  buttons.forEach((button, index) => {
    const right =
      reserveRight + (buttons.length - 1 - index) * (VIDEO_CORNER_SIZE + VIDEO_CORNER_GAP);
    patchStyle(button, {
      position: 'fixed',
      top: `${VIDEO_CORNER_INSET}px`,
      right: `${right}px`,
      'z-index': '650',
      visibility: 'visible',
      opacity: '1',
      'pointer-events': 'auto',
      display: 'inline-flex',
      'align-items': 'center',
      'justify-content': 'center',
      width: `${VIDEO_CORNER_SIZE}px`,
      height: `${VIDEO_CORNER_SIZE}px`,
      padding: '0px',
      margin: '0px',
      'border-radius': '999px',
      background: 'rgba(0, 0, 0, 0.3)',
      color: '#fff',
      overflow: 'visible',
      transform: 'none',
      'box-shadow': 'none',
    });
    if (!button.dataset.torqUtilityHover) {
      button.dataset.torqUtilityHover = '1';
      button.addEventListener('mouseenter', () => {
        if (!button.dataset[UTILITY_PATCH]) return;
        button.style.setProperty('background', 'rgba(255, 255, 255, 0.24)', 'important');
        button.style.setProperty('transform', 'scale(1.08)', 'important');
        button.style.setProperty('box-shadow', '0 0 0 1px rgba(255, 255, 255, 0.4)', 'important');
      });
      button.addEventListener('mouseleave', () => {
        if (!button.dataset[UTILITY_PATCH]) return;
        button.style.setProperty('background', 'rgba(0, 0, 0, 0.3)', 'important');
        button.style.setProperty('transform', 'none', 'important');
        button.style.setProperty('box-shadow', 'none', 'important');
      });
    }
    let node: HTMLElement | null = button.parentElement;
    while (node) {
      const style = getComputedStyle(node);
      const props: Record<string, string> = {};
      if (style.display === 'none') props.display = 'block';
      if (style.visibility === 'hidden') props.visibility = 'visible';
      if (Number.parseFloat(style.opacity) === 0) props.opacity = '1';
      if (style.pointerEvents === 'none') props['pointer-events'] = 'auto';
      if (Object.keys(props).length) {
        patchStyle(node, props);
        const holds = [
          props.display ? 'display' : '',
          props.opacity || props['pointer-events'] ? 'opacity' : '',
          props.visibility ? 'visibility' : '',
        ].filter(Boolean);
        node.dataset.torqUtilityHold = holds.join(' ');
      }
      if (node === fullscreen) break;
      node = node.parentElement;
    }
  });
}

/**
 * The small player (portrait clips, and touch screens) floats its own buttons
 * over the picture. Shift that top row left and keep the center row in one line.
 */
function fitOptionButton(button: HTMLElement, size: number) {
  button.style.width = `${size}px`;
  button.style.height = `${size}px`;
  button.style.minWidth = `${size}px`;
  button.style.padding = '4px';
  button.style.flexShrink = '0';
}

export function layoutVideoControls(
  root: HTMLElement,
  reserveRight: number,
  frameWidth = root.clientWidth,
  utilityVisible = false,
  compact = false
) {
  const cornerButtons =
    root.querySelector('[data-testid="video-corner-actions"]')?.querySelectorAll('button')
      .length || 0;
  const metrics = compactOptionMetrics(frameWidth, cornerButtons > 1);
  for (const node of root.querySelectorAll('div')) {
    if (!(node instanceof HTMLElement)) continue;
    if (node.dataset.testid === 'video-corner-actions') continue;
    if (isTopCluster(node)) {
      node.dataset.torqControlCluster = TOP_CLUSTER;
      node.style.right = `${reserveRight}px`;
      node.style.alignItems = 'center';
      if (compact) {
        node.style.top = `${metrics.inset}px`;
        node.style.gap = `${metrics.gap}px`;
        node.style.maxWidth = `calc(100% - ${reserveRight + metrics.inset}px)`;
        for (const button of node.querySelectorAll(':scope > button')) {
          if (button instanceof HTMLElement) fitOptionButton(button, metrics.size);
        }
      }
    } else if (isFullscreenCluster(node)) {
      node.dataset.torqControlCluster = FULLSCREEN_CLUSTER;
      node.style.zIndex = '6';
      node.style.bottom = `${compact ? metrics.inset : VIDEO_FULLSCREEN_BOTTOM}px`;
      node.style.right = `${compact ? metrics.inset : 10}px`;
      node.style.pointerEvents = 'auto';
      const button = node.querySelector(':scope > button');
      if (button instanceof HTMLElement) {
        button.style.position = 'relative';
        button.style.zIndex = '1';
        if (compact) fitOptionButton(button, metrics.size);
      }
    } else if (isTimeline(node)) {
      node.dataset.torqControlCluster = TIMELINE_CLUSTER;
      const landscape = root.querySelector('[data-testid="video-landscape"]');
      const timelineRight =
        landscape instanceof HTMLElement
          ? VIDEO_TIMELINE_RIGHT + (compact ? metrics.size : 40) + 8
          : VIDEO_TIMELINE_RIGHT;
      node.style.left = '0px';
      node.style.right = `${timelineRight}px`;
      node.style.width = 'auto';
    } else if (isCenterCluster(node)) {
      node.dataset.torqControlCluster = CENTER_CLUSTER;
      node.style.gap = `${centerControlGap(frameWidth)}px`;
      node.style.flexWrap = 'nowrap';
      node.style.justifyContent = 'center';
      node.style.maxWidth = 'calc(100% - 16px)';
    }
  }
  tagVideoTime(root);
  placeFullscreenUtilityButtons(root, reserveRight, utilityVisible);
  placeLandscapeButton(root, compact ? metrics : null);
  if (compact) fillMobileFullscreenVideo(root);
}

/** Sits just left of the fullscreen button. Mobile wide videos use it to turn sideways. */
function placeLandscapeButton(
  root: HTMLElement,
  compact: { size: number; inset: number } | null
) {
  const button = root.querySelector('[data-testid="video-landscape"]');
  if (!(button instanceof HTMLElement)) return;
  const size = compact?.size ?? 40;
  const inset = compact?.inset ?? 10;
  const bottom = compact ? compact.inset : VIDEO_FULLSCREEN_BOTTOM;
  button.style.position = 'absolute';
  button.style.right = `${inset + size + 8}px`;
  button.style.bottom = `${bottom}px`;
  button.style.zIndex = '6';
  button.style.width = `${size}px`;
  button.style.height = `${size}px`;
}

/** Fullscreen leaves a 40px strip under the picture. Stretch it to the frame. */
export function fillMobileFullscreenVideo(root: HTMLElement) {
  const video = root.querySelector('video');
  if (!(video instanceof HTMLElement)) return;
  const fullscreen = currentFullscreenElement();
  const active = Boolean(
    fullscreen && (root.contains(fullscreen) || fullscreen.contains(root))
  );
  if (!active) {
    video.style.removeProperty('height');
    video.style.removeProperty('min-height');
    video.style.removeProperty('max-height');
    return;
  }
  video.style.setProperty('height', '100%', 'important');
  video.style.setProperty('min-height', '100%', 'important');
  video.style.setProperty('max-height', 'none', 'important');
}

/**
 * Portrait clips keep the timeline hidden until a tap. A pointer already
 * moving over the picture should reveal that same timeline and its buttons.
 */
export function revealPlayingControls(root: HTMLElement) {
  for (const node of root.querySelectorAll('div')) {
    if (!(node instanceof HTMLElement)) continue;
    if (node.dataset.torqControlCluster === OVERLAY_CLUSTER) node.style.display = '';
  }
  const video = root.querySelector('video');
  video?.dispatchEvent(new Event('touchstart', { bubbles: true }));
  video?.parentElement?.dispatchEvent(new MouseEvent('mousemove', { bubbles: true }));
}

/** Drops the timeline and buttons the moment the pointer leaves the picture. */
export function hidePlayingControls(root: HTMLElement) {
  for (const node of root.querySelectorAll('div')) {
    if (!(node instanceof HTMLElement)) continue;
    if (!isControlOverlay(node)) continue;
    node.dataset.torqControlCluster = OVERLAY_CLUSTER;
    node.style.display = 'none';
    node.dispatchEvent(new MouseEvent('click', { bubbles: true }));
  }
  root.querySelector('video')?.parentElement?.dispatchEvent(
    new MouseEvent('mouseout', { bubbles: true, relatedTarget: document.body })
  );
}
