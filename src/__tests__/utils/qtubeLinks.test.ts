import { describe, it, expect } from 'vitest';
import {
  buildQTubeAppLink,
  findQTubeChannelLinks,
  findQTubeLinks,
  findQTubeVideoLink,
  parseQTubeChannelLink,
  parseQTubeLink,
  qTubeAttachmentKey,
  qtubeVideoAppLink,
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

  it('parses a copied Q-Tube video link and qortal.link URL', () => {
    const copied =
      'qortal://APP/Q-Tube/video/JonahQ/qtube_vid_anthony-quinn-in-lion-of-the-d_MvUYNm_metadata';
    expect(parseQTubeLink(copied)).toEqual({
      name: 'JonahQ',
      identifier:
        'qtube_vid_anthony-quinn-in-lion-of-the-d_MvUYNm_metadata',
      service: 'DOCUMENT',
    });
    expect(
      parseQTubeLink(
        'https://qortal.link/APP/Q-Tube/video/JonahQ/qtube_vid_anthony-quinn-in-lion-of-the-d_MvUYNm_metadata'
      )
    ).toEqual(parseQTubeLink(copied));
    expect(
      parseQTubeLink(
        'qortal://use-embed/VIDEO?name=JonahQ&identifier=qtube_vid_anthony-quinn-in-lion-of-the-d_MvUYNm'
      )?.identifier
    ).toBe('qtube_vid_anthony-quinn-in-lion-of-the-d_MvUYNm_metadata');
    expect(buildQTubeAppLink(parseQTubeLink(copied)!)).toBe(copied);
    expect(
      qTubeAttachmentKey(parseQTubeLink(copied)!)
    ).toBe(
      'jonahq:qtube_vid_anthony-quinn-in-lion-of-the-d_mvuynm'
    );
  });
});

describe('parseQTubeChannelLink', () => {
  it('reads the channel name from a videos link', () => {
    expect(
      parseQTubeChannelLink(
        'qortal://APP/Q-Tube/channel/Dane%20Wigington/videos'
      )
    ).toEqual({
      url: 'qortal://APP/Q-Tube/channel/Dane%20Wigington/videos',
      name: 'Dane Wigington',
    });
  });

  it('reads a channel link without a trailing section', () => {
    expect(
      parseQTubeChannelLink('qortal://APP/Q-Tube/channel/Alice')
    ).toEqual({
      url: 'qortal://APP/Q-Tube/channel/Alice',
      name: 'Alice',
    });
  });

  it('ignores video links', () => {
    expect(
      parseQTubeChannelLink(
        'qortal://APP/Q-Tube/video/Alice/qtube_vid_hello_abc_metadata'
      )
    ).toBeNull();
  });

  it('finds a channel link in surrounding text', () => {
    expect(
      findQTubeChannelLinks(
        'See qortal://APP/Q-Tube/channel/Dane%20Wigington/videos today'
      )
    ).toEqual([
      {
        url: 'qortal://APP/Q-Tube/channel/Dane%20Wigington/videos',
        name: 'Dane Wigington',
      },
    ]);
  });
});

describe('findQTubeLinks', () => {
  it('finds a complete link in surrounding text', () => {
    const found = findQTubeLinks(
      'Watch this qortal://APP/Q-Tube/video/Alice/qtube_vid_hello_abc_metadata now'
    );
    expect(found).toHaveLength(1);
    expect(found[0].ref.name).toBe('Alice');
    expect(found[0].url).toContain('qortal://APP/Q-Tube/video/Alice/');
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

describe('the link Watch on Q-Tube opens', () => {
  const LINK =
    'qortal://APP/Q-Tube/video/Simon%20James/qtube_vid_project-hail-mary-2026_ryTGo2_metadata?t=90';
  const ref = {
    name: 'Simon James',
    identifier: 'qtube_vid_project-hail-mary-2026_ryTGo2_metadata',
    service: 'DOCUMENT' as const,
  };

  it('is the posted link exactly, with everything after ?', () => {
    expect(qtubeVideoAppLink(LINK, ref)).toBe(LINK);
    expect(
      findQTubeVideoLink(`Watch from 1:30 ${LINK} tonight`, {
        name: 'Simon James',
        identifier: 'qtube_vid_project-hail-mary-2026_ryTGo2_metadata',
      })
    ).toBe(LINK);
  });

  it('opens another form of the link in Q-Tube, keeping its query', () => {
    expect(
      qtubeVideoAppLink(
        'qortal://DOCUMENT/Simon%20James/qtube_vid_project-hail-mary-2026_ryTGo2_metadata?t=90',
        ref
      )
    ).toBe(LINK);
    // A use-embed link's query is the video itself, not a moment.
    expect(
      qtubeVideoAppLink(
        'qortal://use-embed/VIDEO?name=Simon%20James&identifier=qtube_vid_project-hail-mary-2026_ryTGo2',
        ref
      )
    ).toBe(LINK.replace('?t=90', ''));
  });

  it('is nothing when the post never linked that video', () => {
    expect(
      findQTubeVideoLink(LINK, { name: 'Simon James', identifier: 'qtube_vid_other_metadata' })
    ).toBeUndefined();
    expect(findQTubeVideoLink(LINK, {})).toBeUndefined();
  });
});
