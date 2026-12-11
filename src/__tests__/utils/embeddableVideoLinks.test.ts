import { describe, it, expect } from 'vitest';
import { findPastedVideoLink } from '../../utils/embeddableVideoLinks';

describe('findPastedVideoLink', () => {
  it('returns the earliest Q-Tube video link', () => {
    const text =
      'First qortal://APP/Q-Tube/video/Alice/qtube_vid_hello_abc_metadata then qortal://APP/Q-Tube/video/Bob/qtube_vid_other_xyz_metadata';
    const found = findPastedVideoLink(text);
    expect(found?.source).toBe('qtube');
    expect(found?.ref.name).toBe('Alice');
  });

  it('leaves a Subscreen title to its card', () => {
    expect(
      findPastedVideoLink(
        'Watch qortal://APP/Subscreen/title/DOCUMENT/Alice/qtube_vid_hello_abc_metadata'
      )
    ).toBeNull();
  });

  it('keeps the moment a video link starts at', () => {
    const found = findPastedVideoLink(
      'At 1:30: qortal://APP/Q-Tube/video/Simon%20James/qtube_vid_x_abc_metadata?t=90'
    );
    expect(found?.url).toBe(
      'qortal://APP/Q-Tube/video/Simon%20James/qtube_vid_x_abc_metadata?t=90'
    );
  });
});
