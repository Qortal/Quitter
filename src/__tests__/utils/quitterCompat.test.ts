import { describe, expect, it } from 'vitest';
import {
  applyQuitterCompatText,
  buildTorqPostLink,
  collectEmbedSourceUrls,
  extraTextWithoutPostLinks,
  findTorqPostLinks,
  findVideoSourceUrl,
  parseTorqPostLink,
  shouldHideQuitterCompatLink,
  shouldPublishAsRepost,
  stripQuitterCompatLinks,
} from '../../utils/quitterCompat';

const poll = {
  options: [
    { id: 'opt_1', text: 'Yes' },
    { id: 'opt_2', text: 'No' },
  ],
};

describe('quitterCompat', () => {
  it('adds a Torq post link for polls and removes it when the poll is gone', () => {
    const withPoll = applyQuitterCompatText({
      text: 'Weekend plans?',
      name: 'bob',
      identifier: 'POST_1',
      poll,
    });
    expect(withPoll).toBe(
      `Weekend plans?\n\n${buildTorqPostLink('bob', 'POST_1')}`
    );

    expect(
      applyQuitterCompatText({
        text: withPoll,
        name: 'bob',
        identifier: 'POST_1',
        poll: null,
      })
    ).toBe('Weekend plans?');
  });

  it('keeps embed source URLs in published text', () => {
    expect(
      applyQuitterCompatText({
        text: 'Watch this',
        name: 'bob',
        identifier: 'POST_1',
        sourceUrls: [
          'qortal://APP/Q-Tube/video/Alice/qtube_vid_hello_abc_metadata',
        ],
      })
    ).toBe(
      'Watch this\n\nqortal://APP/Q-Tube/video/Alice/qtube_vid_hello_abc_metadata'
    );
  });

  it('strips hidden compat links from the editor', () => {
    expect(
      stripQuitterCompatLinks(
        `Hello\n\n${buildTorqPostLink('bob', 'POST_1')}\n\nqortal://APP/Q-Tube/video/Alice/qtube_vid_hello_abc_metadata`,
        { name: 'bob', identifier: 'POST_1' }
      )
    ).toBe('Hello');
  });

  it('recovers a pasted video URL from published text', () => {
    expect(
      findVideoSourceUrl(
        'Watch qortal://APP/Subscreen/title/DOCUMENT/Alice/qtube_vid_hello_abc_metadata',
        { name: 'Alice', identifier: 'qtube_vid_hello_abc_metadata' }
      )
    ).toBe(
      'qortal://APP/Subscreen/title/DOCUMENT/Alice/qtube_vid_hello_abc_metadata'
    );
  });

  it('hides poll and embed links on Torq when richer UI is available', () => {
    expect(
      shouldHideQuitterCompatLink(buildTorqPostLink('bob', 'POST_1'), {
        postName: 'bob',
        postIdentifier: 'POST_1',
        hasPoll: true,
      })
    ).toBe(true);
    expect(
      shouldHideQuitterCompatLink(
        'qortal://APP/Q-Tube/video/Alice/qtube_vid_hello_abc_metadata',
        { hasEmbeddedVideo: true }
      )
    ).toBe(true);
    expect(
      shouldHideQuitterCompatLink(
        'qortal://APP/Q-Tube/video/Alice/qtube_vid_hello_abc_metadata',
        { hasEmbeddedVideo: false }
      )
    ).toBe(false);
    expect(shouldHideQuitterCompatLink('qortal://APP/Q-Tube')).toBe(true);
    expect(shouldHideQuitterCompatLink('qortal://WEBSITE/Qortal')).toBe(true);
    expect(
      shouldHideQuitterCompatLink(
        'qortal://APP/Subscreen/title/PLAYLIST/subscreen/subscreen_series_peakyblinders'
      )
    ).toBe(true);
    expect(
      collectEmbedSourceUrls([
        { sourceUrl: 'qortal://APP/Q-Tube/video/Alice/vid' },
        { sourceUrl: 'qortal://APP/Q-Tube/video/Alice/vid' },
      ])
    ).toEqual(['qortal://APP/Q-Tube/video/Alice/vid']);
    expect(
      shouldHideQuitterCompatLink('qortal://APP/Quitter/post/alice/POST_9')
    ).toBe(true);
    expect(
      shouldHideQuitterCompatLink(buildTorqPostLink('bob', 'POST_1'), {
        postName: 'bob',
        postIdentifier: 'POST_1',
      })
    ).toBe(false);
    expect(
      shouldHideQuitterCompatLink(
        'qortal://use-embed/IMAGE?name=Alice&identifier=gif-dance1&service=IMAGE&mimeType=image%2Fgif',
        { hasEmbeddedGif: true }
      )
    ).toBe(true);
  });

  it('parses Torq and Quitter share links and treats a link-only post as a repost', () => {
    expect(
      parseTorqPostLink('qortal://APP/Quitter/post/alice/POST_9')
    ).toEqual({ name: 'alice', identifier: 'POST_9' });
    expect(
      parseTorqPostLink('qortal://APP/Torq/post/alice/POST_9.')
    ).toEqual({ name: 'alice', identifier: 'POST_9' });
    expect(
      findTorqPostLinks(
        'See qortal://APP/Quitter/post/alice/POST_9 and qortal://APP/Torq/post/alice/POST_9'
      )
    ).toEqual([
      {
        url: 'qortal://APP/Quitter/post/alice/POST_9',
        name: 'alice',
        identifier: 'POST_9',
      },
    ]);
    expect(
      extraTextWithoutPostLinks(
        'Nice\n\nqortal://APP/Quitter/post/alice/POST_9'
      )
    ).toBe('Nice');
    expect(
      shouldPublishAsRepost({
        text: 'qortal://APP/Quitter/post/alice/POST_9',
        quotedPost: { name: 'alice', identifier: 'POST_9' },
      })
    ).toBe(true);
    expect(
      shouldPublishAsRepost({
        isReply: true,
        text: 'qortal://APP/Quitter/post/alice/POST_9',
        quotedPost: { name: 'alice', identifier: 'POST_9' },
      })
    ).toBe(false);
    expect(
      shouldPublishAsRepost({
        text: 'thoughts qortal://APP/Quitter/post/alice/POST_9',
        quotedPost: { name: 'alice', identifier: 'POST_9' },
      })
    ).toBe(false);
  });
});
