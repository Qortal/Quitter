import { describe, expect, it } from 'vitest';
import {
  imageMimeFromFile,
  isAttachmentThumbnailFile,
  prepareAttachmentThumbnail,
  typedImageFile,
} from '../../utils/attachmentThumbnail';

describe('attachmentThumbnail', () => {
  it('treats extension-only photos as images', () => {
    const file = new File(['xx'], 'cover.PNG');
    expect(isAttachmentThumbnailFile(file)).toBe(true);
    expect(imageMimeFromFile(file)).toBe('image/png');
    expect(typedImageFile(file).type).toBe('image/png');
  });

  it('keeps a small cover publishable when the canvas encoder is unavailable', async () => {
    const file = new File(['cover'], 'cover.png', { type: 'image/png' });
    const prepared = await prepareAttachmentThumbnail(file);
    expect(prepared.size).toBeGreaterThan(0);
    expect(prepared.type.startsWith('image/')).toBe(true);
  });
});
