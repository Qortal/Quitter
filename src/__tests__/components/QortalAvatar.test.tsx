import { describe, it, expect, vi, afterEach } from 'vitest';
import { act, fireEvent, render, screen } from '@testing-library/react';
import { ThemeProvider, createTheme } from '@mui/material/styles';
import {
  QortalAvatar,
  avatarFetchSteps,
  avatarSrcForStep,
} from '../../components/QortalAvatar';
import { qortalAvatarUrl } from '../../utils/mentionSearch';
import {
  rememberLoadedAvatar,
  resetLoadedAvatars,
} from '../../utils/loadedAvatar';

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
    resetLoadedAvatars();
  });

  it('reuses an avatar that already loaded in another place', () => {
    rememberLoadedAvatar(
      'alice',
      qortalAvatarUrl('alice', 'THUMBNAIL', { async: false })
    );
    renderAvatar('alice');
    expect(screen.getByAltText('alice')).toHaveAttribute(
      'src',
      qortalAvatarUrl('alice', 'THUMBNAIL', { async: false })
    );
  });

  it('builds a Qortal thumbnail URL from the logged-in name', () => {
    renderAvatar('alice');
    expect(screen.getByAltText('alice')).toHaveAttribute(
      'src',
      qortalAvatarUrl('alice')
    );
  });

  it('does not fetch a placeholder User avatar', () => {
    renderAvatar('User');
    expect(screen.queryByRole('img')).not.toBeInTheDocument();
  });

  it('starts with the thumbnail even when the original image is allowed later', () => {
    render(
      <ThemeProvider theme={createTheme()}>
        <QortalAvatar name="alice" preferOriginal alt="alice" />
      </ThemeProvider>
    );
    expect(screen.getByAltText('alice')).toHaveAttribute(
      'src',
      qortalAvatarUrl('alice')
    );
    expect(avatarFetchSteps(true).map((step) => step.service)).toEqual([
      'THUMBNAIL',
      'THUMBNAIL',
      'IMAGE',
      'IMAGE',
    ]);
  });

  it('retries the same thumbnail without cache-busting after a first-load 404', () => {
    vi.useFakeTimers();
    renderAvatar('alice');

    fireEvent.error(screen.getByAltText('alice'));

    act(() => {
      vi.advanceTimersByTime(350);
    });

    expect(screen.getByAltText('alice')).toHaveAttribute(
      'src',
      qortalAvatarUrl('alice', 'THUMBNAIL', { async: false })
    );
    expect(screen.getByAltText('alice').getAttribute('src')).not.toContain(
      'try='
    );
  });

  it('falls back to the original image only after both thumbnail attempts fail', () => {
    vi.useFakeTimers();
    render(
      <ThemeProvider theme={createTheme()}>
        <QortalAvatar name="alice" preferOriginal alt="alice" />
      </ThemeProvider>
    );

    fireEvent.error(screen.getByAltText('alice'));
    act(() => {
      vi.advanceTimersByTime(350);
    });
    fireEvent.error(screen.getByAltText('alice'));
    act(() => {
      vi.advanceTimersByTime(350);
    });

    expect(screen.getByAltText('alice')).toHaveAttribute(
      'src',
      qortalAvatarUrl('alice', 'IMAGE', { async: false })
    );
  });

  it('builds step URLs without rewriting an explicit src', () => {
    expect(
      avatarSrcForStep('alice', '/custom.png', {
        service: 'IMAGE',
        async: true,
      })
    ).toBe('/custom.png');
  });
});
