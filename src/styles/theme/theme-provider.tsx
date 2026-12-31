import React, { FC, useEffect, useMemo } from 'react';
import { ThemeProvider } from '@mui/material/styles';
import { CssBaseline, GlobalStyles } from '@mui/material';
import { closeButtonStyles, resolveTorqTheme } from './theme';
import { revRingGlobalStyles } from '../revRing';

// The same for every theme: gold reads on light and dark alike.
const REV_RING_STYLES = revRingGlobalStyles();
import { HIDDEN_POST_MARKER } from '../../utils/contentFilters';
import { EnumTheme, themeAtom } from '../../state/global/system';
import {
  colorModeAtom,
  normalizeColorMode,
  normalizeUiTheme,
  uiThemeAtom,
} from '../../state/global/settings';
import { applyDocumentChrome, paintedMode } from '../../utils/hubBoot';
import { useAtomValue } from 'jotai';

interface ThemeProviderWrapperProps {
  children: React.ReactNode;
}

const ThemeProviderWrapper: FC<ThemeProviderWrapperProps> = ({ children }) => {
  const hubMode =
    useAtomValue(themeAtom) === EnumTheme.LIGHT ? 'light' : 'dark';
  const uiTheme = normalizeUiTheme(useAtomValue(uiThemeAtom));
  const colorMode = normalizeColorMode(useAtomValue(colorModeAtom));
  const mode = paintedMode(hubMode, uiTheme, colorMode);
  const theme = useMemo(() => resolveTorqTheme(mode, uiTheme), [mode, uiTheme]);

  useEffect(() => {
    applyDocumentChrome(mode, uiTheme);
  }, [mode, uiTheme]);

  return (
    <ThemeProvider theme={theme}>
      <CssBaseline />
      <GlobalStyles
        styles={{
          ':root': {
            '--torq-accent': theme.palette.primary.main,
            '--torq-like': theme.palette.error.main,
            '--torq-repost': theme.palette.success.main,
            '--torq-chrome': theme.torq.chrome,
            '--torq-chrome-strong': theme.torq.chromeStrong,
            '--torq-chrome-soft': theme.torq.chromeSoft,
            '--torq-chrome-muted': theme.torq.chromeMuted,
            '--torq-chrome-faint': theme.torq.chromeFaint,
            '--torq-app-gradient': theme.torq.appGradient,
            '--scrollbar-thumb-active-color': theme.torq.primarySoft,
          },
          [`div:has(> [${HIDDEN_POST_MARKER}])`]: {
            display: 'none !important',
          },
        }}
      />
      <GlobalStyles styles={closeButtonStyles(theme)} />
      <GlobalStyles styles={REV_RING_STYLES} />
      {children}
    </ThemeProvider>
  );
};

export default ThemeProviderWrapper;
