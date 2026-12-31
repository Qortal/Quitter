import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { ThemeProvider, createTheme } from '@mui/material/styles';

import { ConfirmDialog } from '../../components/ConfirmDialog';

// MUI components require a theme; provide a minimal one
const theme = createTheme();

const renderDialog = (props: Partial<React.ComponentProps<typeof ConfirmDialog>> = {}) => {
  const defaults = {
    open: true,
    title: 'Delete post?',
    message: 'This action cannot be undone.',
    onConfirm: vi.fn(),
    onCancel: vi.fn(),
  };
  const merged = { ...defaults, ...props };
  return {
    ...render(
      <ThemeProvider theme={theme}>
        <ConfirmDialog {...merged} />
      </ThemeProvider>
    ),
    onConfirm: merged.onConfirm,
    onCancel: merged.onCancel,
  };
};

describe('ConfirmDialog', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('renders with the provided title and message', () => {
    renderDialog({ title: 'Remove user?', message: 'Are you sure?' });
    expect(screen.getByText('Remove user?')).toBeInTheDocument();
    expect(screen.getByText('Are you sure?')).toBeInTheDocument();
  });

  it('renders default confirm and cancel button labels', () => {
    renderDialog();
    expect(screen.getByRole('button', { name: /confirm/i })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /cancel/i })).toBeInTheDocument();
  });

  it('renders custom confirmText and cancelText', () => {
    renderDialog({ confirmText: 'Yes, delete', cancelText: 'Keep it' });
    expect(screen.getByRole('button', { name: /yes, delete/i })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /keep it/i })).toBeInTheDocument();
  });

  it('calls onConfirm when the confirm button is clicked', async () => {
    const user = userEvent.setup();
    const { onConfirm, onCancel } = renderDialog();

    await user.click(screen.getByRole('button', { name: /confirm/i }));

    expect(onConfirm).toHaveBeenCalledTimes(1);
    expect(onCancel).not.toHaveBeenCalled();
  });

  it('calls onCancel when the cancel button is clicked', async () => {
    const user = userEvent.setup();
    const { onConfirm, onCancel } = renderDialog();

    await user.click(screen.getByRole('button', { name: /cancel/i }));

    expect(onCancel).toHaveBeenCalledTimes(1);
    expect(onConfirm).not.toHaveBeenCalled();
  });

  it('does not render dialog content when open is false', () => {
    renderDialog({ open: false });
    // MUI Dialog removes content from the DOM when closed
    expect(screen.queryByText('Delete post?')).not.toBeInTheDocument();
  });

  it('calls onCancel when clicking the backdrop (onClose)', async () => {
    const user = userEvent.setup();
    const { onCancel } = renderDialog();

    // Press Escape to close the dialog (MUI triggers onClose → onCancel)
    await user.keyboard('{Escape}');

    expect(onCancel).toHaveBeenCalled();
  });

  it('makes the confirm button red, or primary for going ahead', () => {
    const { unmount } = renderDialog({ confirmText: 'Discard' });
    expect(screen.getByRole('button', { name: 'Discard' })).toHaveStyle({
      backgroundColor: theme.palette.error.main,
    });
    unmount();

    renderDialog({ confirmText: 'Share', confirmColor: 'primary' });
    expect(screen.getByRole('button', { name: 'Share' })).toHaveStyle({
      backgroundColor: theme.palette.primary.main,
    });
  });

  it('focuses the confirm button, or Cancel when asked', () => {
    const { unmount } = renderDialog({ confirmText: 'Discard' });
    expect(screen.getByRole('button', { name: 'Discard' })).toHaveFocus();
    unmount();

    // Enter or Space straight after opening must not lose anything for good.
    renderDialog({ confirmText: 'Discard', initialFocus: 'cancel' });
    expect(screen.getByRole('button', { name: 'Cancel' })).toHaveFocus();
  });

  it('does not call onConfirm without user interaction', () => {
    const { onConfirm } = renderDialog();
    expect(onConfirm).not.toHaveBeenCalled();
  });

  it('offers a second way to go ahead when given one', async () => {
    const onSecondary = vi.fn();
    const { onConfirm, onCancel } = renderDialog({
      confirmText: 'Repost',
      secondaryText: 'Quote',
      onSecondary,
    });
    await userEvent.click(screen.getByRole('button', { name: 'Quote' }));
    expect(onSecondary).toHaveBeenCalledTimes(1);
    expect(onConfirm).not.toHaveBeenCalled();
    expect(onCancel).not.toHaveBeenCalled();
  });

  it('shows no second button by default', () => {
    renderDialog();
    expect(screen.getAllByRole('button')).toHaveLength(2);
  });
});
