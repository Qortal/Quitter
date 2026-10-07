import { useCallback, useEffect, useRef, useState } from 'react';

type FullscreenDocument = Document & {
  webkitFullscreenElement?: Element | null;
  webkitExitFullscreen?: () => Promise<void> | void;
};

type FullscreenElement = HTMLElement & {
  webkitRequestFullscreen?: () => Promise<void> | void;
};

function fullscreenElement() {
  const doc = document as FullscreenDocument;
  return doc.fullscreenElement || doc.webkitFullscreenElement || null;
}

function quietly(run: (() => Promise<void> | void) | undefined) {
  try {
    const pending = run?.();
    if (pending && typeof pending.catch === 'function') {
      void pending.catch(() => undefined);
    }
  } catch {
    // The browser said no; reading mode still fills the app.
  }
}

/**
 * A phone or tablet. Hub turns the whole activity sideways for any HTML
 * fullscreen view there, which is wrong for a page of text, so reading mode
 * fills the app and stays upright instead.
 */
export function touchReader() {
  if (typeof window.matchMedia !== 'function') return false;
  return window.matchMedia('(pointer: coarse)').matches;
}

/**
 * Full-screen reading for the document previews. On a computer it also asks
 * for browser fullscreen, so the page covers Hub's own window; leaving that
 * (Esc) leaves reading mode too.
 */
export function useReadingMode(open: boolean) {
  const [reading, setReading] = useState(false);
  const ownsFullscreen = useRef(false);

  const leaveFullscreen = useCallback(() => {
    if (!ownsFullscreen.current) return;
    ownsFullscreen.current = false;
    if (!fullscreenElement()) return;
    const doc = document as FullscreenDocument;
    quietly(
      doc.exitFullscreen?.bind(doc) || doc.webkitExitFullscreen?.bind(doc)
    );
  }, []);

  const enterReading = useCallback(() => {
    setReading(true);
    if (touchReader() || fullscreenElement()) return;
    const root = document.documentElement as FullscreenElement;
    const request =
      root.requestFullscreen?.bind(root) ||
      root.webkitRequestFullscreen?.bind(root);
    if (!request) return;
    ownsFullscreen.current = true;
    try {
      const pending = request();
      if (pending && typeof pending.catch === 'function') {
        void pending.catch(() => {
          ownsFullscreen.current = false;
        });
      }
    } catch {
      ownsFullscreen.current = false;
    }
  }, []);

  const exitReading = useCallback(() => {
    setReading(false);
    leaveFullscreen();
  }, [leaveFullscreen]);

  const toggleReading = useCallback(() => {
    if (reading) exitReading();
    else enterReading();
  }, [enterReading, exitReading, reading]);

  useEffect(() => {
    const onChange = () => {
      if (!ownsFullscreen.current || fullscreenElement()) return;
      ownsFullscreen.current = false;
      setReading(false);
    };
    document.addEventListener('fullscreenchange', onChange);
    document.addEventListener('webkitfullscreenchange', onChange);
    return () => {
      document.removeEventListener('fullscreenchange', onChange);
      document.removeEventListener('webkitfullscreenchange', onChange);
    };
  }, []);

  useEffect(() => {
    if (!open) exitReading();
  }, [exitReading, open]);

  useEffect(() => leaveFullscreen, [leaveFullscreen]);

  return { reading, enterReading, exitReading, toggleReading };
}

/**
 * Reading-mode controls fade after a few quiet seconds; a tap on the page
 * brings them back or hides them again. `hold` keeps them up, e.g. while a
 * menu from the bar is open.
 */
export function useReaderChrome(active: boolean, hold = false, delay = 3500) {
  const [shown, setShown] = useState(true);
  const timer = useRef<number | null>(null);

  const stop = useCallback(() => {
    if (timer.current == null) return;
    window.clearTimeout(timer.current);
    timer.current = null;
  }, []);

  const wake = useCallback(() => {
    stop();
    setShown(true);
    if (!active || hold) return;
    timer.current = window.setTimeout(() => {
      timer.current = null;
      setShown(false);
    }, delay);
  }, [active, delay, hold, stop]);

  const toggle = useCallback(() => {
    if (shown) {
      stop();
      setShown(false);
    } else {
      wake();
    }
  }, [shown, stop, wake]);

  useEffect(() => {
    wake();
    return stop;
  }, [wake, stop]);

  return { shown: shown || !active, wake, toggle };
}
