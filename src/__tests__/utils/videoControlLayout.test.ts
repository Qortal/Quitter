import { describe, expect, it, vi } from 'vitest';
import {
  centerControlGap,
  compactOptionMetrics,
  layoutVideoControls,
  fillMobileFullscreenVideo,
  findFullscreenButton,
  hidePlayingControls,
  isCenterPlayButton,
  pointerHoldsControls,
  revealPlayingControls,
  videoCornerReserve,
  VIDEO_CORNER_INSET,
  VIDEO_COMPACT_INSET,
  VIDEO_FULLSCREEN_BOTTOM,
  VIDEO_TIMELINE_RIGHT,
} from '../../utils/videoControlLayout';

function cluster(styles: Record<string, string>) {
  const el = document.createElement('div');
  Object.assign(el.style, styles);
  el.append(document.createElement('button'));
  return el;
}

describe('videoControlLayout', () => {
  it('reserves the top-right corner for Save and a rightmost Minimize', () => {
    expect(videoCornerReserve(true, true)).toBe(110);
    expect(videoCornerReserve(true, false)).toBe(60);
    expect(videoCornerReserve(false, true)).toBe(VIDEO_CORNER_INSET);
  });

  it('tightens the center controls when the frame is narrow', () => {
    expect(centerControlGap(640)).toBe(36);
    expect(centerControlGap(240)).toBe(28);
    expect(centerControlGap(160)).toBe(8);
  });

  it('moves the player top row aside and keeps the center row on one line', () => {
    const root = document.createElement('div');
    const top = cluster({
      position: 'absolute',
      display: 'flex',
      top: '10px',
      right: '10px',
    });
    const center = cluster({
      position: 'absolute',
      display: 'flex',
      top: '50%',
      left: '50%',
      transform: 'translate(-50%, -50%)',
      gap: '50px',
    });
    center.append(document.createElement('button'), document.createElement('button'));
    const ours = cluster({
      position: 'absolute',
      display: 'flex',
      top: '10px',
      right: '10px',
    });
    ours.dataset.testid = 'video-corner-actions';
    root.append(top, center, ours);

    layoutVideoControls(root, 110, 240);

    expect(top.style.right).toBe('110px');
    expect(top.style.alignItems).toBe('center');
    expect(center.style.gap).toBe('28px');
    expect(center.style.flexWrap).toBe('nowrap');
    expect(ours.style.right).toBe('10px');

    layoutVideoControls(root, VIDEO_CORNER_INSET, 240);
    expect(top.style.right).toBe('10px');
  });

  it('pulls every option button inside a rounded phone frame', () => {
    const metrics = compactOptionMetrics(340, true);
    expect(metrics.inset).toBe(VIDEO_COMPACT_INSET);
    expect(metrics.reserve).toBeGreaterThan(metrics.inset + metrics.size);

    const root = document.createElement('div');
    const top = cluster({
      position: 'absolute',
      display: 'flex',
      top: '10px',
      right: '10px',
    });
    top.append(document.createElement('button'));
    const fullscreen = cluster({
      position: 'absolute',
      bottom: '20px',
      right: '10px',
    });
    const corner = document.createElement('div');
    corner.dataset.testid = 'video-corner-actions';
    corner.append(document.createElement('button'), document.createElement('button'));
    root.append(top, fullscreen, corner);

    layoutVideoControls(root, metrics.reserve, 340, false, true);

    expect(top.style.top).toBe(`${metrics.inset}px`);
    expect(top.style.right).toBe(`${metrics.reserve}px`);
    const option = top.querySelector('button') as HTMLElement;
    expect(option.style.width).toBe(`${metrics.size}px`);
    expect(fullscreen.style.right).toBe(`${metrics.inset}px`);
    expect(fullscreen.style.bottom).toBe(`${metrics.inset}px`);
    expect(corner.style.right).toBe('');
  });

  it('keeps the fullscreen button in the bottom-right and shortens the timeline', () => {
    const root = document.createElement('div');
    const fullscreen = cluster({
      position: 'absolute',
      bottom: '20px',
      right: '10px',
    });
    const timeline = document.createElement('div');
    Object.assign(timeline.style, {
      position: 'absolute',
      bottom: '5px',
      width: '100%',
      display: 'flex',
      flexDirection: 'column',
    });
    root.append(fullscreen, timeline);

    layoutVideoControls(root, 10, 320);

    expect(fullscreen.style.bottom).toBe(`${VIDEO_FULLSCREEN_BOTTOM}px`);
    expect(fullscreen.style.right).toBe('10px');
    expect(fullscreen.style.zIndex).toBe('6');
    expect(fullscreen.querySelector('button')?.style.zIndex).toBe('1');
    expect(timeline.style.right).toBe(`${VIDEO_TIMELINE_RIGHT}px`);
    expect(timeline.style.width).toBe('auto');
  });

  it('places the horizontal-video button to the left of fullscreen', () => {
    const root = document.createElement('div');
    const fullscreen = cluster({
      position: 'absolute',
      bottom: '20px',
      right: '10px',
    });
    const landscape = document.createElement('button');
    landscape.dataset.testid = 'video-landscape';
    const timeline = document.createElement('div');
    Object.assign(timeline.style, {
      position: 'absolute',
      bottom: '5px',
      width: '100%',
      display: 'flex',
      flexDirection: 'column',
    });
    root.append(fullscreen, landscape, timeline);

    layoutVideoControls(root, 10, 320, false, true);

    expect(landscape.style.right).toBe('60px');
    expect(Number.parseFloat(timeline.style.right)).toBeGreaterThan(VIDEO_TIMELINE_RIGHT);
  });

  it('pins subtitle and speed into the fullscreen corner', () => {
    const root = document.createElement('div');
    const frame = document.createElement('div');
    const bar = document.createElement('div');
    bar.style.opacity = '0';
    bar.style.pointerEvents = 'none';
    const hidden = document.createElement('div');
    hidden.style.display = 'none';
    const subtitles = document.createElement('button');
    subtitles.innerHTML = '<svg><path d="M20 4H4c-1.1 0-2 .9-2 2v12"></path></svg>';
    const speed = document.createElement('button');
    speed.innerHTML = '<svg data-testid="SlowMotionVideoIcon"></svg>';
    const corner = document.createElement('div');
    corner.dataset.testid = 'video-corner-actions';
    const decoy = document.createElement('button');
    decoy.innerHTML = '<svg><path d="M20 4H4c-1.1 0-2 .9-2 2v12"></path></svg>';
    corner.append(decoy);
    hidden.append(subtitles, speed);
    bar.append(hidden);
    frame.append(bar, corner);
    root.append(frame);

    const original = Object.getOwnPropertyDescriptor(document, 'fullscreenElement');
    Object.defineProperty(document, 'fullscreenElement', {
      configurable: true,
      get: () => frame,
    });
    try {
      layoutVideoControls(root, 110, 1280, false);
      expect(subtitles.style.position).toBe('');

      layoutVideoControls(root, 110, 1280, true);
      expect(subtitles.style.position).toBe('fixed');
      expect(subtitles.style.top).toBe('10px');
      expect(subtitles.style.right).toBe('160px');
      expect(subtitles.style.zIndex).toBe('650');
      expect(speed.style.right).toBe('110px');
      expect(speed.style.visibility).toBe('visible');
      expect(hidden.style.display).toBe('block');
      expect(bar.style.opacity).toBe('1');
      expect(bar.style.pointerEvents).toBe('auto');
      expect(decoy.style.position).toBe('');

      layoutVideoControls(root, 10, 1280, false);
      expect(subtitles.style.position).toBe('');
      expect(subtitles.style.right).toBe('');
      expect(speed.style.visibility).toBe('');
      expect(hidden.style.display).toBe('none');
      expect(bar.style.opacity).toBe('0');
      expect(bar.style.pointerEvents).toBe('none');
    } finally {
      if (original) Object.defineProperty(document, 'fullscreenElement', original);
      else delete (document as { fullscreenElement?: Element }).fullscreenElement;
    }
  });

  it('asks the player to show its controls from the video element', () => {
    const root = document.createElement('div');
    const video = document.createElement('video');
    const seen = vi.fn();
    root.addEventListener('touchstart', seen);
    root.append(video);

    revealPlayingControls(root);

    expect(seen).toHaveBeenCalledOnce();
  });

  it('hides the control overlay as soon as the pointer leaves', () => {
    const root = document.createElement('div');
    const overlay = document.createElement('div');
    Object.assign(overlay.style, {
      position: 'absolute',
      top: '0px',
      right: '0px',
      bottom: '0px',
      left: '0px',
      zIndex: '1',
    });
    const seen = vi.fn();
    overlay.addEventListener('click', seen);
    root.append(overlay);

    hidePlayingControls(root);

    expect(overlay.style.display).toBe('none');
    expect(seen).toHaveBeenCalledOnce();
  });

  it('marks the time readout so fullscreen can enlarge it', () => {
    const root = document.createElement('div');
    const time = document.createElement('p');
    time.textContent = '00:04 / 00:58';
    const waiting = document.createElement('p');
    waiting.textContent = ' / ';
    const label = document.createElement('p');
    label.textContent = 'Loading 4 / 58 chunks';
    root.append(time, waiting, label);
    document.body.append(root);

    layoutVideoControls(root, 10);

    expect(time.dataset.torqVideoTime).toBe('1');
    expect(waiting.dataset.torqVideoTime).toBe('1');
    expect(label.dataset.torqVideoTime).toBeUndefined();
    root.remove();
  });

  it('finds the fullscreen button in the wide player bar by its icon', () => {
    const root = document.createElement('div');
    const bar = document.createElement('div');
    const play = document.createElement('button');
    const fullscreen = document.createElement('button');
    const icon = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
    const drawing = document.createElementNS('http://www.w3.org/2000/svg', 'path');
    drawing.setAttribute('d', 'M7 14H5v5h5v-2H7zm-2-4h2V7h3V5H5zm12 7h-3v2h5v-5h-2zM14 5v2h3v3h2V5z');
    icon.append(drawing);
    fullscreen.append(icon);
    bar.append(play, fullscreen);
    root.append(bar);

    expect(findFullscreenButton(root)).toBe(fullscreen);
    expect(findFullscreenButton(document.createElement('div'))).toBeNull();
  });

  it('tells play/pause apart from rewind and forward in the center row', () => {
    const center = document.createElement('div');
    Object.assign(center.style, {
      position: 'absolute',
      display: 'flex',
      transform: 'translate(-50%, -50%)',
    });
    const [rewind, play, forward] = [0, 1, 2].map(() => document.createElement('button'));
    center.append(rewind, play, forward);
    document.body.append(center);

    expect(isCenterPlayButton(play)).toBe(true);
    expect(isCenterPlayButton(rewind)).toBe(false);
    expect(isCenterPlayButton(forward)).toBe(false);
    center.remove();
  });

  it('keeps the controls up while the timeline is under the pointer or being dragged', () => {
    const slider = document.createElement('span');
    slider.className = 'MuiSlider-root';
    const thumb = document.createElement('span');
    slider.append(thumb);
    const picture = document.createElement('video');

    expect(pointerHoldsControls(thumb)).toBe(true);
    expect(pointerHoldsControls(picture)).toBe(false);
    expect(pointerHoldsControls(picture, 1)).toBe(true);
  });

  it('stretches a fullscreen video to the bottom of the frame', () => {
    const root = document.createElement('div');
    const frame = document.createElement('div');
    const video = document.createElement('video');
    video.style.height = 'calc(100vh - 40px)';
    frame.append(video);
    root.append(frame);
    document.body.append(root);
    const original = Object.getOwnPropertyDescriptor(document, 'fullscreenElement');
    Object.defineProperty(document, 'fullscreenElement', {
      configurable: true,
      get: () => frame,
    });

    fillMobileFullscreenVideo(root);
    expect(video.style.getPropertyValue('height')).toBe('100%');
    expect(video.style.getPropertyPriority('height')).toBe('important');

    Object.defineProperty(document, 'fullscreenElement', {
      configurable: true,
      get: () => null,
    });
    fillMobileFullscreenVideo(root);
    expect(video.style.getPropertyValue('height')).toBe('');

    if (original) Object.defineProperty(document, 'fullscreenElement', original);
    else delete (document as { fullscreenElement?: Element }).fullscreenElement;
    root.remove();
  });
});
