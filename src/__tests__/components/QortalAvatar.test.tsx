import { describe, it, expect, vi, afterEach } from 'vitest';
import { act, fireEvent, render, screen } from '@testing-library/react';
import { ThemeProvider, createTheme } from '@mui/material/styles';
import { QortalAvatar, withAvatarRetry } from '../../components/QortalAvatar';
import { qortalAvatarUrl } from '../../utils/mentionSearch';

function renderAvatar(name?: string, src?: string) {
  render(
    <ThemeProvider theme={createTheme()}>
      <QortalAvatar name={name} src={src} alt={name || 'avatar'} />
    </ThemeProvider>
  );
}

describe('QortalAvatar', () => {
  afterEach(() => {
    vi.useRealTimers();
  });

  it('builds a Qortal thumbnail URL from the logged-in name', () => {
    renderAvatar('alice');
    expect(screen.getByAltText('alice')).toHaveAttribute(
      'src',
      expect.stringContaining(qortalAvatarUrl('alice'))
    );
  });

  it('does not fetch a placeholder User avatar', () => {
    renderAvatar('User');
    expect(screen.queryByRole('img')).not.toBeInTheDocument();
  });

  it('does not append retries onto data URLs used for transparent avatars', () => {
    expect(withAvatarRetry('data:image/png;base64,abc', 1)).toBe(
      'data:image/png;base64,abc'
    );
    expect(withAvatarRetry('/arbitrary/IMAGE/alice/qortal_avatar?async=true', 1)).toBe(
      '/arbitrary/IMAGE/alice/qortal_avatar?async=true&try=1'
    );
  });

  it('uses the original image when asked so transparent avatars stay clear', () => {
    render(
      <ThemeProvider theme={createTheme()}>
        <QortalAvatar name="alice" preferOriginal alt="alice" />
      </ThemeProvider>
    );
    expect(screen.getByAltText('alice')).toHaveAttribute(
      'src',
      expect.stringContaining(qortalAvatarUrl('alice', 'IMAGE'))
    );
  });

  it('retries after Qortal returns a first-load 404', () => {
    vi.useFakeTimers();
    renderAvatar('alice');

    const img = screen.getByAltText('alice');
    fireEvent.error(img);

    act(() => {
      vi.advanceTimersByTime(500);
    });

    expect(screen.getByAltText('alice')).toHaveAttribute(
      'src',
      expect.stringContaining('try=1')
    );
  });
});
