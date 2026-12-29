import { useEffect, useRef } from 'react';
import {
  To,
  useLocation,
  useNavigate,
  useNavigationType,
} from 'react-router-dom';
import { EnumTheme, themeAtom } from '../state/global/system';
import {
  OPEN_REV_COMPOSER_ACTION,
  OPEN_REV_COMPOSER_RECEIVED_ACTION,
  revComposeRequestAtom,
  toRevComposeFile,
} from '../state/global/revCompose';
import { fromAncestorFrame } from '../utils/hostFrames';
import { useSetAtom } from 'jotai';
import { useTranslation } from 'react-i18next';
import { supportedLanguages } from '../i18n/i18n';
import {
  clearHubNonManualNavigation,
  markHubNavigationAsNonManual,
  noteHistorySearch,
  notifyHubDisplayedPath,
  stepHubHistory,
  toAppPath,
  withHistorySearch,
} from '../utils/hubLocation';
import {
  readHubFrameTheme,
  readHubLang,
  rememberHubFrameTheme,
  rememberHubLang,
  stripHubChromeSearch,
} from '../utils/hubBoot';

type Language = 'ar' | 'de' | 'en' | 'es' | 'et' | 'fr' | 'it' | 'pt' | 'ru' | 'ja' | 'zh';
type Theme = 'dark' | 'light';

export const useIframe = () => {
  const setTheme = useSetAtom(themeAtom);
  const setRevComposeRequest = useSetAtom(revComposeRequestAtom);
  const { i18n } = useTranslation();
  const location = useLocation();
  const navigationType = useNavigationType();
  const pathnameRef = useRef(location.pathname);

  const navigate = useNavigate();

  useEffect(() => {
    pathnameRef.current = location.pathname;
    stripHubChromeSearch();
    // A replace (profile tabs, closing a Rev opened from a link) swaps GO's
    // Back step instead of adding one, as it does in the router.
    notifyHubDisplayedPath(location.pathname, {
      replace: navigationType === 'REPLACE',
      pop: navigationType === 'POP',
    });
    // Only a new path is reported; the type comes with it.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [location.pathname]);

  // After the entry above is made. Another hashtag changes only the query.
  useEffect(() => {
    noteHistorySearch(location.search);
  }, [location.pathname, location.search]);

  useEffect(() => {
    // Hub doesn't pass the mouse's back and forward buttons on to the app,
    // and a browser's own Back would skip the list Hub's Back follows.
    function handleMouseHistoryButton(event: MouseEvent) {
      const delta = event.button === 3 ? -1 : event.button === 4 ? 1 : 0;
      if (!delta) return;
      event.preventDefault();
      if (event.type !== 'mouseup') return;
      const step = stepHubHistory(delta);
      if (step === null) return;
      const path = toAppPath(step) as string;
      if (path === pathnameRef.current) {
        clearHubNonManualNavigation();
        return;
      }
      navigate(withHistorySearch(path));
    }

    window.addEventListener('mousedown', handleMouseHistoryButton, true);
    window.addEventListener('mouseup', handleMouseHistoryButton, true);
    return () => {
      window.removeEventListener('mousedown', handleMouseHistoryButton, true);
      window.removeEventListener('mouseup', handleMouseHistoryButton, true);
    };
  }, [navigate]);

  useEffect(() => {
    const themeColorDefault = readHubFrameTheme();
    if (themeColorDefault === 'dark') {
      setTheme(EnumTheme.DARK);
    } else if (themeColorDefault === 'light') {
      setTheme(EnumTheme.LIGHT);
    }

    // Not the node's _qdnLang: a reload without ?lang= gets "en" there.
    const languageDefault = readHubLang();

    if (supportedLanguages?.includes(languageDefault)) {
      i18n.changeLanguage(languageDefault);
    }

    // A host may send a request more than once until Torq answers.
    const revComposeRequestIds = new Set<string>();

    function handleNavigation(event: {
      data: {
        action: string;
        path: To;
        theme: Theme;
        language: Language;
        currentIndex?: number;
        requestId?: unknown;
        file?: unknown;
      };
      source?: MessageEventSource | null;
    }) {
      if (event.data?.action === OPEN_REV_COMPOSER_ACTION) {
        // GO's share sheet: the Rev editor, with the shared photo or video.
        if (!fromAncestorFrame(event.source ?? null)) return;
        const requestId =
          typeof event.data.requestId === 'string' ? event.data.requestId : '';
        (event.source as Window).postMessage(
          { action: OPEN_REV_COMPOSER_RECEIVED_ACTION, requestId },
          '*'
        );
        if (requestId) {
          if (revComposeRequestIds.has(requestId)) return;
          revComposeRequestIds.add(requestId);
        }
        setRevComposeRequest({
          id: requestId || `host-${Date.now()}`,
          file: toRevComposeFile(event.data.file),
        });
      } else if (event.data?.action === 'PERFORMING_NON_MANUAL') {
        markHubNavigationAsNonManual(event.data.currentIndex);
      } else if (event.data?.action === 'NAVIGATE_TO_PATH' && event.data.path) {
        const path = toAppPath(event.data.path);
        // The router reports only a new path, so a Back to this one would
        // leave the mark for the next page Torq opens.
        if (path === pathnameRef.current) clearHubNonManualNavigation();
        navigate(withHistorySearch(path));

        // Send a response back to the parent window after navigation is handled
        window.parent.postMessage(
          { action: 'NAVIGATION_SUCCESS', path: event.data.path },
          '*'
        );
      } else if (event.data?.action === 'THEME_CHANGED' && event.data.theme) {
        const themeColor = event.data.theme;
        if (themeColor === 'dark' || themeColor === 'light') {
          rememberHubFrameTheme(themeColor);
          setTheme(themeColor === 'dark' ? EnumTheme.DARK : EnumTheme.LIGHT);
        }
      } else if (
        event.data?.action === 'LANGUAGE_CHANGED' &&
        event.data.language
      ) {
        // Kept even when Torq has no translation for it, so a reload passes
        // on what Hub shows, as Hub would.
        rememberHubLang(event.data.language);
        if (!supportedLanguages?.includes(event.data.language)) return;
        i18n.changeLanguage(event.data.language);
      }
    }

    window.addEventListener('message', handleNavigation);

    return () => {
      window.removeEventListener('message', handleNavigation);
    };
  }, [navigate, setTheme, setRevComposeRequest]);
  return { navigate };
};
