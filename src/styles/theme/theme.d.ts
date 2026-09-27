import '@mui/material/styles';

export type TorqUiThemeId = 'quitter' | 'hub30' | 'x' | 'white';

export interface TorqThemeTokens {
  id: TorqUiThemeId;
  chrome: string;
  chromeStrong: string;
  chromeSoft: string;
  chromeMuted: string;
  chromeFaint: string;
  appGradient: string;
  appGlow: string;
  fadeEdge: string;
  embedFill: string;
  primarySoft: string;
}

declare module '@mui/material/styles' {
  interface Theme {
    torq: TorqThemeTokens;
  }
  interface ThemeOptions {
    torq?: Partial<TorqThemeTokens>;
  }
  interface TypeBackground {
    surface?: string;
    elevated?: string;
  }
}
