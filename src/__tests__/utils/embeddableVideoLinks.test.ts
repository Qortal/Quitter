import { describe, it, expect } from 'vitest';
import { findPastedVideoLink } from '../../utils/embeddableVideoLinks';

describe('findPastedVideoLink', () => {
  it('returns the earliest Q-Tube or Subscreen link', () => {
    const text =
      'First qortal://APP/Subscreen/title/DOCUMENT/Alice/qtube_vid_hello_abc_metadata then qortal://APP/Q-Tube/video/Bob/qtube_vid_other_xyz_metadata';
    const found = findPastedVideoLink(text);
    expect(found?.source).toBe('subscreen');
    expect(found && 'ref' in found ? found.ref.name : null).toBe('Alice');
  });

  it('finds a Q-Tube link when no Subscreen link is present', () => {
    const found = findPastedVideoLink(
      'Watch qortal://APP/Q-Tube/video/Alice/qtube_vid_hello_abc_metadata'
    );
    expect(found?.source).toBe('qtube');
  });
});
