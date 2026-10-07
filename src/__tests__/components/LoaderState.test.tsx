import { describe, expect, it } from 'vitest';
import { render, screen } from '@testing-library/react';
import { ThemeProvider, createTheme } from '@mui/material/styles';
import { LoaderItem, LoaderState } from '../../components/LoaderState';

function allCss() {
  return [...document.styleSheets]
    .flatMap((sheet) => {
      try {
        return [...sheet.cssRules].map((rule) => rule.cssText);
      } catch {
        return [];
      }
    })
    .join('\n');
}

describe('LoaderState', () => {
  it('shows an action under the empty message', () => {
    render(
      <ThemeProvider theme={createTheme()}>
        <LoaderState
          status="NO_RESULTS"
          emptyTitle="Nothing here"
          emptyMessage="Try something else."
          action={<button type="button">Do it</button>}
        />
      </ThemeProvider>
    );
    const message = screen.getByText('Try something else.');
    const action = screen.getByRole('button', { name: 'Do it' });
    expect(screen.getByText('Nothing here')).toBeInTheDocument();
    expect(
      message.compareDocumentPosition(action) & Node.DOCUMENT_POSITION_FOLLOWING
    ).toBeTruthy();
  });

  it('shows only a spinner while loading', () => {
    render(
      <ThemeProvider theme={createTheme()}>
        <LoaderState
          status="LOADING"
          action={<button type="button">Do it</button>}
        />
      </ThemeProvider>
    );
    expect(screen.getByRole('progressbar')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Do it' })).toBeNull();
  });

  it('pulses with a keyframe name of its own', () => {
    const { container } = render(
      <ThemeProvider theme={createTheme()}>
        <LoaderItem />
      </ThemeProvider>
    );
    expect(container.firstElementChild).toBeInTheDocument();
    const css = allCss();
    // A shared name like 'pulse' is replaced by whichever sheet loads last.
    expect(css).not.toMatch(/@keyframes pulse\b/);
    expect(css).toMatch(/@keyframes animation-\w+/);
  });
});
