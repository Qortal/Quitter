/**
 * Helpers for the Rev editor's tests. Each test file still mocks qapp-core,
 * revMedia, revQdn and revDrafts itself, because vi.mock is hoisted.
 */
import type { ReactElement } from 'react';
import { fireEvent, render, screen } from '@testing-library/react';
import { ThemeProvider, createTheme } from '@mui/material/styles';
import type { RevDraftItem } from '../utils/revDrafts';
import { REV_DEFAULT_BACKGROUND } from '../utils/revLayers';

export function renderEditor(ui: ReactElement) {
  return render(<ThemeProvider theme={createTheme()}>{ui}</ThemeProvider>);
}

/** Picks these files in the editor's file chooser, in this order. */
export function choose(...files: File[]) {
  fireEvent.change(screen.getByTestId('rev-file-input'), {
    target: { files },
  });
}

export const photo = (name = 'sunset.jpg') =>
  new File(['photo'], name, { type: 'image/jpeg' });

export const clip = (name = 'clip.mp4') =>
  new File(['clip'], name, { type: 'video/mp4' });

/** The thumbs along the strip, in order. */
export const thumbs = () => screen.queryAllByTestId('rev-strip-thumb');

/** A photo Rev as a draft keeps it. */
export function draftRev(
  id: string,
  overrides: Partial<RevDraftItem> = {}
): RevDraftItem {
  return {
    id,
    media: {
      type: 'image',
      mimeType: 'image/jpeg',
      width: 1080,
      height: 1920,
      fileName: `${id}.jpg`,
      size: 5,
    },
    // As a 9:16 photo starts: centred, filling the stage.
    edit: {
      frame: {
        background: REV_DEFAULT_BACKGROUND,
        media: { x: 540, y: 960, scale: 1, rotation: 0 },
      },
      layers: [],
      strokes: [],
    },
    likeEmoji: null,
    ...overrides,
  };
}
