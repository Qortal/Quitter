import { describe, expect, it } from 'vitest';
import { filenameForImageDataUrl } from '../../utils/saveImage';

describe('filenameForImageDataUrl', () => {
  it('uses the data URL mime type for the file extension', () => {
    expect(filenameForImageDataUrl('data:image/png;base64,aaa', 0)).toBe(
      'torq-photo-1.png'
    );
    expect(filenameForImageDataUrl('data:image/jpeg;base64,aaa', 3)).toBe(
      'torq-photo-4.jpg'
    );
  });
});
