import { describe, it, expect, vi } from 'vitest';
import { fireEvent, render, screen } from '@testing-library/react';
import { ThemeProvider, createTheme } from '@mui/material/styles';
import { HiddenUserNotice } from '../../components/HiddenUserNotice';

function renderNotice(
  onViewFeed = vi.fn(),
  onUnhide = vi.fn()
) {
  render(
    <ThemeProvider theme={createTheme()}>
      <HiddenUserNotice
        userName="bob"
        onBack={vi.fn()}
        onUnhide={onUnhide}
        onViewFeed={onViewFeed}
      />
    </ThemeProvider>
  );
  return { onViewFeed, onUnhide };
}

describe('HiddenUserNotice', () => {
  it('lets you fetch a hidden profile feed for this visit without unhiding', () => {
    const { onViewFeed, onUnhide } = renderNotice();

    expect(screen.getByText('User hidden')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'View feed anyway' }));

    expect(onViewFeed).toHaveBeenCalled();
    expect(onUnhide).not.toHaveBeenCalled();
  });

  it('can still unhide from the same screen', () => {
    const { onUnhide } = renderNotice();
    fireEvent.click(screen.getByRole('button', { name: 'Unhide' }));
    expect(onUnhide).toHaveBeenCalled();
  });
});
