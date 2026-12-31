import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen } from '@testing-library/react';
import { ThemeProvider, createTheme } from '@mui/material/styles';

const fetchQdnBlob = vi.hoisted(() => vi.fn());

vi.mock('qapp-core', () => ({
  showSuccess: vi.fn(),
  showError: vi.fn(),
}));

vi.mock('../../utils/saveQdnFile', () => ({
  saveQdnFile: vi.fn(),
}));

vi.mock('../../utils/qdnAttachments', async (importOriginal) => {
  const actual =
    await importOriginal<typeof import('../../utils/qdnAttachments')>();
  return { ...actual, fetchQdnBlob };
});

import { TextPreviewDialog } from '../../components/TextPreviewDialog';

const attachment = {
  name: 'PixelMage',
  service: 'FILE',
  identifier: 'qshare_file_notes_7gJUg3',
  filename: 'notes.txt',
  mimeType: 'text/plain',
  title: 'Field notes',
};

function renderDialog() {
  return render(
    <ThemeProvider theme={createTheme()}>
      <TextPreviewDialog
        open
        attachment={attachment}
        onClose={() => undefined}
      />
    </ThemeProvider>
  );
}

function pinch(stage: HTMLElement, from: number, to: number) {
  fireEvent.touchStart(stage, {
    touches: [
      { clientX: 100, clientY: 100 },
      { clientX: 100 + from, clientY: 100 },
    ],
  });
  fireEvent.touchMove(stage, {
    touches: [
      { clientX: 100, clientY: 100 },
      { clientX: 100 + to, clientY: 100 },
    ],
  });
  fireEvent.touchEnd(stage, { touches: [], changedTouches: [] });
}

describe('TextPreviewDialog', () => {
  beforeEach(() => {
    fetchQdnBlob.mockReset();
    fetchQdnBlob.mockResolvedValue(
      new Blob(['Day one.\nThe river was high.'], { type: 'text/plain' })
    );
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('resizes the text with the buttons and a pinch', async () => {
    renderDialog();
    const text = await screen.findByText(/The river was high/);
    expect(text).toHaveStyle({ fontSize: '16px' });

    fireEvent.click(screen.getByRole('button', { name: 'Larger text' }));
    expect(text).toHaveStyle({ fontSize: '18px' });
    expect(screen.getByText('113%')).toBeInTheDocument();

    const stage = screen.getByTestId('text-preview-stage');
    pinch(stage, 100, 200);
    expect(text).toHaveStyle({ fontSize: '36px' });
    expect(screen.getByRole('button', { name: 'Larger text' })).toBeDisabled();

    fireEvent.click(screen.getByRole('button', { name: 'Default text size' }));
    expect(text).toHaveStyle({ fontSize: '16px' });

    pinch(stage, 100, 50);
    expect(text).toHaveStyle({ fontSize: '12px' });
  });

  it('reads full screen with the controls floating and tap to hide', async () => {
    renderDialog();
    await screen.findByText(/The river was high/);
    expect(screen.getByText('Field notes')).toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: 'Full screen' }));
    expect(screen.queryByText('Field notes')).toBeNull();
    const toolbar = screen.getByRole('toolbar');
    expect(toolbar).toHaveAttribute('data-shown', 'true');

    const stage = screen.getByTestId('text-preview-stage');
    fireEvent.touchStart(stage, { touches: [{ clientX: 40, clientY: 40 }] });
    fireEvent.touchEnd(stage, {
      touches: [],
      changedTouches: [{ clientX: 40, clientY: 40 }],
    });
    expect(toolbar).toHaveAttribute('data-shown', 'false');

    fireEvent.keyDown(screen.getByRole('dialog'), { key: 'Escape' });
    expect(screen.getByText('Field notes')).toBeInTheDocument();
  });
});
