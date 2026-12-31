import type { SwipeDirection } from './tabSwipe';

/** The label's colours, from the theme. */
export interface SwipePeekColors {
  text: string;
  fill: string;
  border: string;
  /** Once letting go would open the tab. */
  armedText: string;
  armedFill: string;
}

/** The screen box the content being swiped takes up. */
export interface SwipePeekArea {
  left: number;
  right: number;
  /** The middle of its part on screen, where the label rides. */
  middle: number;
}

export interface SwipePeek {
  /** Names the tab that way, beside the content as it moves off. */
  show(
    label: string,
    direction: SwipeDirection,
    area: SwipePeekArea,
    colors: SwipePeekColors
  ): void;
  /** The content's shift; `armed` once letting go would open the tab. */
  move(shift: number, armed: boolean): void;
  hide(): void;
  destroy(): void;
}

/** Between the content's edge and the label riding in beside it. */
const GAP_PX = 18;
/** The label is fully there once the content has moved this far. */
const FADE_IN_PX = 72;
const CHEVRON_NEXT = 'M9.3 5.7 15.6 12l-6.3 6.3';
const CHEVRON_PREV = 'M14.7 5.7 8.4 12l6.3 6.3';
const SVG_NS = 'http://www.w3.org/2000/svg';
/** Colours change and it pops as it fills; it follows the finger at once. */
const MOTION =
  'background-color 140ms ease, color 140ms ease, border-color 140ms ease, scale 160ms cubic-bezier(0.34, 1.56, 0.64, 1)';

/**
 * A small pill naming the tab a sideways swipe leads to. It rides in beside
 * the content as that moves off, stops in the middle of the screen, and
 * fills in once letting go would open the tab. It lives on <body> while a
 * swipe lasts, out of React's way, and is only ever moved by transform.
 */
export function createSwipePeek(): SwipePeek {
  let pill: HTMLDivElement | null = null;
  let text: HTMLSpanElement | null = null;
  let icon: SVGPathElement | null = null;
  let shown: {
    direction: SwipeDirection;
    area: SwipePeekArea;
    colors: SwipePeekColors;
    width: number;
    height: number;
  } | null = null;
  let armedNow = false;
  let hideTimer = 0;

  const build = () => {
    const element = document.createElement('div');
    element.setAttribute('aria-hidden', 'true');
    element.setAttribute('data-swipe-peek', '');
    Object.assign(element.style, {
      position: 'fixed',
      left: '0',
      top: '0',
      zIndex: '20',
      display: 'flex',
      alignItems: 'center',
      gap: '2px',
      padding: '8px 12px',
      borderRadius: '999px',
      borderStyle: 'solid',
      borderWidth: '1px',
      fontFamily: 'inherit',
      fontSize: '14px',
      fontWeight: '650',
      lineHeight: '1.2',
      whiteSpace: 'nowrap',
      pointerEvents: 'none',
      userSelect: 'none',
      boxShadow: '0 6px 20px rgba(0, 0, 0, 0.18)',
      opacity: '0',
      willChange: 'transform, opacity',
      transition: MOTION,
    });
    const svg = document.createElementNS(SVG_NS, 'svg');
    svg.setAttribute('viewBox', '0 0 24 24');
    svg.setAttribute('width', '18');
    svg.setAttribute('height', '18');
    svg.style.flexShrink = '0';
    const path = document.createElementNS(SVG_NS, 'path');
    path.setAttribute('fill', 'none');
    path.setAttribute('stroke', 'currentColor');
    path.setAttribute('stroke-width', '2.4');
    path.setAttribute('stroke-linecap', 'round');
    path.setAttribute('stroke-linejoin', 'round');
    svg.appendChild(path);
    const label = document.createElement('span');
    element.append(label, svg);
    pill = element;
    text = label;
    icon = path;
    return element;
  };

  const paint = (armed: boolean) => {
    if (!pill || !shown) return;
    const { colors } = shown;
    pill.style.color = armed ? colors.armedText : colors.text;
    pill.style.backgroundColor = armed ? colors.armedFill : colors.fill;
    pill.style.borderColor = armed ? colors.armedFill : colors.border;
    pill.style.scale = armed ? '1.06' : '1';
  };

  return {
    show(label, direction, area, colors) {
      window.clearTimeout(hideTimer);
      const element = pill ?? build();
      if (!element.isConnected) document.body.appendChild(element);
      if (text) text.textContent = label;
      if (icon) {
        icon.setAttribute('d', direction === 1 ? CHEVRON_NEXT : CHEVRON_PREV);
      }
      // The chevron points the way the tab lies.
      element.style.flexDirection = direction === 1 ? 'row' : 'row-reverse';
      element.style.transition = MOTION;
      element.style.opacity = '0';
      shown = {
        direction,
        area,
        colors,
        width: element.offsetWidth,
        height: element.offsetHeight,
      };
      armedNow = false;
      paint(false);
    },
    move(shift, armed) {
      if (!pill || !shown) return;
      const { direction, area, width, height } = shown;
      const centred = (area.left + area.right) / 2 - width / 2;
      const x =
        direction === 1
          ? Math.max(area.right + shift + GAP_PX, centred)
          : Math.min(area.left + shift - GAP_PX - width, centred);
      const y = area.middle - height / 2;
      pill.style.transform = `translate3d(${Math.round(x)}px, ${Math.round(y)}px, 0)`;
      pill.style.opacity = String(
        Math.max(0, Math.min(1, Math.abs(shift) / FADE_IN_PX))
      );
      if (armed !== armedNow) {
        armedNow = armed;
        paint(armed);
      }
    },
    hide() {
      const element = pill;
      shown = null;
      armedNow = false;
      if (!element?.isConnected) return;
      element.style.transition = `${MOTION}, opacity 140ms ease`;
      element.style.opacity = '0';
      window.clearTimeout(hideTimer);
      hideTimer = window.setTimeout(() => element.remove(), 160);
    },
    destroy() {
      window.clearTimeout(hideTimer);
      pill?.remove();
      pill = null;
      text = null;
      icon = null;
      shown = null;
    },
  };
}
