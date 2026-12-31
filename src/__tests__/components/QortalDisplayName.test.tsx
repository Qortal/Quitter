import { describe, it, expect } from 'vitest';
import { render, screen } from '@testing-library/react';
import { ThemeProvider, createTheme } from '@mui/material/styles';
import { QortalDisplayName } from '../../components/QortalDisplayName';
import { NAME_CANCEL_MARK } from '../../utils/mentionSearch';

describe('QortalDisplayName', () => {
  it('renders a normal name unchanged', () => {
    render(
      <ThemeProvider theme={createTheme()}>
        <QortalDisplayName name="alice" />
      </ThemeProvider>
    );
    expect(screen.getByText('alice')).toBeInTheDocument();
    expect(document.querySelector('[data-cancelled-name="true"]')).toBeNull();
  });

  it('crosses out names that contain the Braille blank mark', () => {
    const name = `alice${NAME_CANCEL_MARK}`;
    render(
      <ThemeProvider theme={createTheme()}>
        <QortalDisplayName name={name} prefix="@" />
      </ThemeProvider>
    );
    expect(
      document.querySelector('[data-cancelled-name="true"]')
    ).toHaveTextContent(`@${name}`);
  });
});
