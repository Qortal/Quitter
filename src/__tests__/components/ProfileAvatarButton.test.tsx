import { describe, it, expect, vi } from 'vitest';
import { fireEvent, render, screen } from '@testing-library/react';
import { ThemeProvider, createTheme } from '@mui/material/styles';
import { ProfileAvatarButton } from '../../components/ProfileAvatarButton';
import { qortalAvatarUrl } from '../../utils/mentionSearch';

vi.mock('qapp-core', () => ({
  showSuccess: vi.fn(),
  showError: vi.fn(),
}));

describe('ProfileAvatarButton', () => {
  it('opens the profile avatar fullscreen when clicked', () => {
    render(
      <ThemeProvider theme={createTheme()}>
        <ProfileAvatarButton name="alice">
          <img alt="alice avatar" src={qortalAvatarUrl('alice')} />
        </ProfileAvatarButton>
      </ThemeProvider>
    );

    fireEvent.click(screen.getByRole('button', { name: 'View alice avatar' }));

    const viewer = screen.getByAltText('Photo 1');
    expect(viewer).toHaveAttribute('src', qortalAvatarUrl('alice'));

    fireEvent.error(viewer);
    expect(screen.getByAltText('Photo 1')).toHaveAttribute(
      'src',
      qortalAvatarUrl('alice', 'THUMBNAIL', { async: false })
    );
  });
});
