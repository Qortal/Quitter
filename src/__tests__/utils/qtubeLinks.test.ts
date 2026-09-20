import { describe, it, expect } from 'vitest';
import {
  findQTubeLinks,
  parseQTubeLink,
  removeUrlFromText,
} from '../../utils/qtubeLinks';

describe('parseQTubeLink', () => {
  it('parses a Q-Tube app video link with metadata id', () => {
    expect(
      parseQTubeLink(
        'qortal://APP/Q-Tube/video/Simon%20James/qtube_vid_hello_abc_metadata'
      )
    ).toEqual({
      name: 'Simon James',
      identifier: 'qtube_vid_hello_abc_metadata',
      service: 'DOCUMENT',
    });
  });

  it('adds _metadata to a raw qtube_vid identifier', () => {
    expect(
      parseQTubeLink('qortal://APP/Q-Tube/video/Alice/qtube_vid_hello_abc')
    ).toEqual({
      name: 'Alice',
      identifier: 'qtube_vid_hello_abc_metadata',
      service: 'DOCUMENT',
    });
  });

  it('parses a VIDEO resource link as a metadata document', () => {
    expect(
      parseQTubeLink('qortal://VIDEO/Alice/qtube_vid_hello_abc')
    ).toEqual({
      name: 'Alice',
      identifier: 'qtube_vid_hello_abc_metadata',
      service: 'DOCUMENT',
    });
  });

  it('ignores unrelated DOCUMENT links', () => {
    expect(
      parseQTubeLink('qortal://DOCUMENT/Alice/some-other-doc')
    ).toBeNull();
  });
});

describe('findQTubeLinks', () => {
  it('finds a complete link in surrounding text', () => {
    const found = findQTubeLinks(
      'Watch this qortal://APP/Q-Tube/video/Alice/qtube_vid_hello_abc_metadata now'
    );
    expect(found).toHaveLength(1);
    expect(found[0].ref.name).toBe('Alice');
  });
});

describe('removeUrlFromText', () => {
  it('removes the pasted Q-Tube URL', () => {
    expect(
      removeUrlFromText(
        'Watch qortal://APP/Q-Tube/video/Alice/qtube_vid_hello_abc_metadata',
        'qortal://APP/Q-Tube/video/Alice/qtube_vid_hello_abc_metadata'
      )
    ).toBe('Watch');
  });
});
