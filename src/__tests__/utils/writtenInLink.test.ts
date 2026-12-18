import { describe, expect, it } from 'vitest';
import { writtenInLink } from '../../utils/writtenInLink';
import { writtenInAppLink } from '../../utils/carriedReactions';
import { tqc1Subjects } from '../../utils/tqc1';

const ARTICLE = '7l1NGsWiY0SgPb-k3h9w2';
const VIDEO = 'qtube_vid_jason-crowe_abc123_metadata';

describe('writtenInLink', () => {
  it('opens a SubWire article, by its author’s name as registered', () => {
    const subject = tqc1Subjects.qdn('DOCUMENT', 'Simon James', ARTICLE);
    expect(writtenInLink('SubWire', subject, 'Simon James')).toBe(
      `qortal://APP/SubWire/article/Simon%20James/${ARTICLE}`
    );
    // No publisher known: the subject's lower-case name still finds it.
    expect(writtenInLink('SubWire', subject)).toBe(
      `qortal://APP/SubWire/article/simon%20james/${ARTICLE}`
    );
    // Someone else's name isn't used for the author.
    expect(writtenInLink('SubWire', subject, 'Bob')).toBe(
      `qortal://APP/SubWire/article/simon%20james/${ARTICLE}`
    );
  });

  it('opens the article in the SubWire test copy it was written in', () => {
    const subject = tqc1Subjects.qdn('DOCUMENT', 'Simon James', ARTICLE);
    expect(writtenInLink('GsB', subject, 'Simon James')).toBe(
      `qortal://APP/GsB/article/Simon%20James/${ARTICLE}`
    );
  });

  it('opens SubWire itself for a thread that isn’t one of its articles', () => {
    const subject = tqc1Subjects.qdn('DOCUMENT', 'Alice', 'q-post-1');
    expect(writtenInLink('SubWire', subject, 'Alice')).toBe(
      'qortal://APP/SubWire'
    );
  });

  it('opens a Q-Tube video, playlist or TV series', () => {
    expect(
      writtenInLink(
        'Q-Tube',
        tqc1Subjects.qdn('DOCUMENT', 'Stonecrow', VIDEO),
        'Stonecrow'
      )
    ).toBe(`qortal://APP/Q-Tube/video/Stonecrow/${VIDEO}`);
    expect(
      writtenInLink(
        'Q-Tube',
        tqc1Subjects.qdn('PLAYLIST', 'Stonecrow', 'qtube_playlist_x1'),
        'Stonecrow'
      )
    ).toBe('qortal://APP/Q-Tube/playlist/Stonecrow/qtube_playlist_x1');
    expect(
      writtenInLink('Q-Tube', 'app:subscreen:subscreen_series_abc', null)
    ).toBe('qortal://APP/Q-Tube/title/PLAYLIST/subscreen/subscreen_series_abc');
    // The new Q-Tube, while it runs as NewPipe.
    expect(
      writtenInLink(
        'NewPipe',
        tqc1Subjects.qdn('DOCUMENT', 'Stonecrow', VIDEO),
        'Stonecrow'
      )
    ).toBe(`qortal://APP/NewPipe/video/Stonecrow/${VIDEO}`);
  });

  it('opens any other app itself', () => {
    expect(
      writtenInLink('Q-Blog', tqc1Subjects.qdn('BLOG_POST', 'bob', 'p1'))
    ).toBe('qortal://APP/Q-Blog');
    expect(writtenInLink('Q Chess', 'app:q chess:game-1')).toBe(
      'qortal://APP/Q%20Chess'
    );
    expect(writtenInLink('Q-Tube', null)).toBe('qortal://APP/Q-Tube');
  });

  it('gives nothing without an app', () => {
    expect(writtenInLink('', 'tx:abc')).toBeNull();
    expect(writtenInLink(null, 'tx:abc')).toBeNull();
  });
});

describe('writtenInAppLink', () => {
  it('reads only an app link from a reply', () => {
    expect(writtenInAppLink({ appLink: ' qortal://APP/SubWire ' })).toBe(
      'qortal://APP/SubWire'
    );
    expect(
      writtenInAppLink({
        appLink: `qortal://APP/SubWire/article/Simon%20James/${ARTICLE}`,
      })
    ).toBe(`qortal://APP/SubWire/article/Simon%20James/${ARTICLE}`);
    expect(writtenInAppLink({ appLink: 'https://example.com' })).toBeNull();
    expect(writtenInAppLink({ appLink: 'qortal://WEBSITE/site' })).toBeNull();
    expect(writtenInAppLink({ appLink: 'qortal://APP/' })).toBeNull();
    expect(writtenInAppLink({ appLink: 42 })).toBeNull();
    expect(writtenInAppLink(null)).toBeNull();
  });
});
