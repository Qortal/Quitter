import { afterEach, describe, expect, it } from 'vitest';
import { act, render, screen } from '@testing-library/react';
import { useTheme } from '@mui/material/styles';
import ThemeProviderWrapper from '../../styles/theme/theme-provider';
import { createTestStore, jotaiWrapper } from '../../test/jotaiTestHelpers';
import { EnumTheme, themeAtom } from '../../state/global/system';
import {
  colorModeAtom,
  COLOR_MODE_STORAGE_KEY,
  uiThemeAtom,
  UI_THEME_HUB,
  UI_THEME_STORAGE_KEY,
  UI_THEME_WHITE,
  type ColorModeChoice,
  type TorqUiThemeId,
} from '../../state/global/settings';

function PaletteMode() {
  return <span data-testid="mode">{useTheme().palette.mode}</span>;
}

function renderTheme(
  hub: EnumTheme,
  ui: TorqUiThemeId,
  choice: ColorModeChoice
) {
  const store = createTestStore([
    [themeAtom, hub],
    [uiThemeAtom, ui],
    [colorModeAtom, choice],
  ]);
  const Wrapper = jotaiWrapper(store);
  render(
    <Wrapper>
      <ThemeProviderWrapper>
        <PaletteMode />
      </ThemeProviderWrapper>
    </Wrapper>
  );
  return store;
}

/** Let jsdom normalise the colour the same way it did for the page. */
function cssBackground(color: string): string {
  const probe = document.createElement('div');
  probe.style.background = color;
  return probe.style.background;
}

describe('ThemeProviderWrapper', () => {
  afterEach(() => {
    localStorage.removeItem(COLOR_MODE_STORAGE_KEY);
    localStorage.removeItem(UI_THEME_STORAGE_KEY);
    const root = document.documentElement;
    root.removeAttribute('data-theme');
    root.removeAttribute('data-ui-theme');
    root.style.background = '';
    root.style.colorScheme = '';
    document.body.style.background = '';
  });

  it('follows Hub until light or dark is picked in Settings', () => {
    const store = renderTheme(EnumTheme.LIGHT, UI_THEME_HUB, 'hub');
    const root = document.documentElement;
    expect(screen.getByTestId('mode')).toHaveTextContent('light');
    expect(root.getAttribute('data-theme')).toBe('light');

    act(() => store.set(colorModeAtom, 'dark'));
    expect(screen.getByTestId('mode')).toHaveTextContent('dark');
    expect(root.getAttribute('data-theme')).toBe('dark');
    expect(root.style.background).toBe(cssBackground('#0E0F14'));

    // Hub switching now changes nothing.
    act(() => store.set(themeAtom, EnumTheme.DARK));
    act(() => store.set(themeAtom, EnumTheme.LIGHT));
    expect(screen.getByTestId('mode')).toHaveTextContent('dark');

    act(() => store.set(colorModeAtom, 'hub'));
    expect(screen.getByTestId('mode')).toHaveTextContent('light');
    expect(root.getAttribute('data-theme')).toBe('light');
  });

  it('picks light over a dark Hub', () => {
    renderTheme(EnumTheme.DARK, UI_THEME_HUB, 'light');
    expect(screen.getByTestId('mode')).toHaveTextContent('light');
    expect(document.documentElement.style.background).toBe(
      cssBackground('#EEE7DC')
    );
  });

  it('keeps the White Theme light whatever is picked', () => {
    renderTheme(EnumTheme.DARK, UI_THEME_WHITE, 'dark');
    expect(screen.getByTestId('mode')).toHaveTextContent('light');
    expect(document.documentElement.getAttribute('data-theme')).toBe('light');
  });
});
