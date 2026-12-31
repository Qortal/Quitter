import { describe, it, expect, vi } from 'vitest';
import { render, screen } from '@testing-library/react';

vi.mock('../../utils/gifMediaCache', () => ({
  cancelLibraryGifRequest: vi.fn(),
  rememberGifAspect: vi.fn(),
  requestLibraryGifUrl: vi.fn(async () => 'blob:dance'),
}));

import { GifImage } from '../../components/GifImage';

describe('GifImage', () => {
  it('keeps its picture layered inside itself, under buttons laid over it', async () => {
    render(
      <div style={{ position: 'relative' }}>
        <GifImage
          eager
          fill
          alt="dance"
          gif={{ name: 'alice', identifier: 'gif-dance', service: 'IMAGE' }}
        />
        <button type="button" style={{ position: 'absolute' }}>
          Remove gif 1
        </button>
      </div>
    );

    const picture = await screen.findByAltText('dance');
    // The picture's z-index must not compete with the remove button.
    expect(picture.parentElement).toHaveStyle({ isolation: 'isolate' });
  });
});
