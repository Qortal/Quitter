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
  stripQuitterCompatRichText,
  cardEmbedTextParts,
  composeAroundCardEmbeds,
  splitAroundCardEmbeds,
  visiblePostText,
  visibleRichPostText,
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

  it('links Quitter readers to Torq for GIFs, files, and big photo sets', () => {
    const link = buildTorqPostLink('bob', 'POST_1');
    const publish = (content: {
      imageCount?: number;
      gifCount?: number;
      attachmentCount?: number;
    }) =>
      applyQuitterCompatText({
        text: 'Look',
        name: 'bob',
        identifier: 'POST_1',
        ...content,
      });

    expect(publish({ gifCount: 1 })).toBe(`Look\n\n${link}`);
    expect(publish({ attachmentCount: 1 })).toBe(`Look\n\n${link}`);
    expect(publish({ imageCount: 5 })).toBe(`Look\n\n${link}`);
    expect(publish({ imageCount: 4 })).toBe('Look');
    expect(publish({})).toBe('Look');
    expect(
      applyQuitterCompatText({
        text: `Look\n\n${link}`,
        name: 'bob',
        identifier: 'POST_1',
        imageCount: 2,
      })
    ).toBe('Look');
  });

  it('hides the post’s own Torq link on Torq whenever it was added for Quitter', () => {
    const link = buildTorqPostLink('bob', 'POST_1');
    const own = { postName: 'bob', postIdentifier: 'POST_1' };
    expect(
      shouldHideQuitterCompatLink(link, { ...own, hasEmbeddedGif: true })
    ).toBe(true);
    expect(
      shouldHideQuitterCompatLink(link, { ...own, hasEmbeddedAttachment: true })
    ).toBe(true);
    expect(shouldHideQuitterCompatLink(link, { ...own, imageCount: 6 })).toBe(
      true
    );
    expect(shouldHideQuitterCompatLink(link, { ...own, imageCount: 4 })).toBe(
      false
    );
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

  it('does not count hidden attachment embeds as visible post text', () => {
    const embed =
      'qortal://use-embed/ATTACHMENT?name=Simmon%20James&identifier=qshare_file_song_abc123&service=AUDIO&fileName=LucianoPavarotti-IhateYou.mp3&mimeType=audio%2Fmpeg&title=LucianoPavarotti%20-%20I%20hate%20You&source=qshare';
    expect(visiblePostText(`Testest\n\n${embed}`)).toBe('Testest');
    expect(
      visibleRichPostText(`<b>Testest</b><p><br></p><p>${embed}</p>`)
    ).toBe('Testest');
    expect(visiblePostText(`See https://example.com`)).toBe(
      'See https://example.com'
    );
  });

  it('strips hidden compat links from the editor', () => {
    const embed =
      'qortal://use-embed/ATTACHMENT?name=Simmon%20James&identifier=qshare_file_song_abc123&service=AUDIO&fileName=song.mp3';
    expect(
      stripQuitterCompatLinks(
        `Hello\n\n${buildTorqPostLink('bob', 'POST_1')}\n\nqortal://APP/Q-Tube/video/Alice/qtube_vid_hello_abc_metadata`,
        { name: 'bob', identifier: 'POST_1' }
      )
    ).toBe('Hello');
    expect(stripQuitterCompatLinks(`Short note\n\n${embed}`)).toBe('Short note');
    expect(
      stripQuitterCompatRichText(`<b>Short note</b><p>${embed}</p>`, {
        name: 'bob',
        identifier: 'POST_1',
      })
    ).toBe('<b>Short note</b>');
  });

  it('keeps a video link the author kept as text when the post is edited', () => {
    const link =
      'qortal://APP/Q-Tube/video/Alice/qtube_vid_hello_abc_metadata';
    const text = `Watch this as a link\n\n${link}`;
    expect(
      stripQuitterCompatLinks(text, {
        name: 'bob',
        identifier: 'POST_1',
        plainLinks: [link],
      })
    ).toBe(text);
    expect(
      stripQuitterCompatLinks(text, { name: 'bob', identifier: 'POST_1' })
    ).toBe('Watch this as a link');
  });

  it('keeps Q-App and group links in the editor so their cards come back', () => {
    const text =
      'A link to a Q-App,\n\nqortal://APP/Torq\n\nqortal://use-group/action-join/groupid-42';
    expect(
      stripQuitterCompatLinks(text, { name: 'Carol', identifier: 'POST_8' })
    ).toBe(text);
    expect(
      stripQuitterCompatRichText('<b>A link</b><p>qortal://APP/Torq</p>', {
        name: 'Carol',
        identifier: 'POST_8',
      })
    ).toBe('<b>A link</b><p>qortal://APP/Torq</p>');
    // The feed still shows those links as cards, not as text.
    expect(visiblePostText(text)).toBe('A link to a Q-App,');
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
    expect(
      shouldHideQuitterCompatLink('qortal://APP/Q-Tube', {
        plainLinks: ['qortal://APP/Q-Tube'],
      })
    ).toBe(false);
    expect(
      splitAroundCardEmbeds(
        'Above\n\nqortal://APP/Q-Tube/channel/Dane%20Wigington/videos\n\nUnder'
      )
    ).toEqual({
      before: 'Above',
      after: 'Under',
      urls: ['qortal://APP/Q-Tube/channel/Dane%20Wigington/videos'],
    });
    expect(
      cardEmbedTextParts(
        'Above\n\nqortal://APP/Q-Tube/channel/Dane%20Wigington/videos\n\nUnder'
      )
    ).toEqual({ before: 'Above', after: 'Under' });
    expect(
      composeAroundCardEmbeds(
        'Above',
        ['qortal://APP/Q-Tube/channel/Dane%20Wigington/videos'],
        'Under'
      )
    ).toBe(
      'Above\n\nqortal://APP/Q-Tube/channel/Dane%20Wigington/videos\n\nUnder'
    );
    expect(
      visiblePostText('See qortal://APP/Q-Tube/channel/Dane%20Wigington/videos', {
        plainLinks: ['qortal://APP/Q-Tube/channel/Dane%20Wigington/videos'],
      })
    ).toBe('See qortal://APP/Q-Tube/channel/Dane%20Wigington/videos');
    expect(
      shouldHideQuitterCompatLink(
        'qortal://APP/Q-Tube/channel/Dane%20Wigington/videos'
      )
    ).toBe(true);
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
      parseTorqPostLink('qortal://APP/Torq/post/alice/POST_9#reply-b')
    ).toEqual({ name: 'alice', identifier: 'POST_9', focusId: 'reply-b' });
    expect(
      parseTorqPostLink('qortal://APP/Torq/post/alice/POST_9/reply/reply-b')
    ).toEqual({ name: 'alice', identifier: 'POST_9', focusId: 'reply-b' });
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
    expect(
      shouldPublishAsRepost({
        text: 'qortal://APP/Quitter/post/alice/POST_9',
        plainLinks: ['qortal://APP/Quitter/post/alice/POST_9'],
      })
    ).toBe(false);
  });
});
