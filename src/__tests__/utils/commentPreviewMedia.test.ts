import { describe, expect, it } from 'vitest';
import { commentPreviewMedia } from '../../utils/commentPreviewMedia';
import { summarizeReplyBody } from '../../hooks/replyThread';

const video =
  'qortal://use-embed/ATTACHMENT?name=Simon+James&service=VIDEO&identifier=subscreen_trailervid_abc&mimeType=video%2Fmp4&fileName=trailer.mp4';

describe('commentPreviewMedia', () => {
  it('keeps the caption and marks a video attachment', () => {
    expect(commentPreviewMedia(`Bugonia Trailer ${video}`)).toEqual({
      text: 'Bugonia Trailer',
      kinds: ['video'],
    });
  });

  it('marks photos, audio, files, and gifs from embed links', () => {
    expect(
      commentPreviewMedia(
        'qortal://use-embed/ATTACHMENT?name=alice&service=IMAGE&identifier=shot&mimeType=image%2Fjpeg&fileName=shot.jpg'
      ).kinds
    ).toEqual(['image']);
    expect(
      commentPreviewMedia(
        'qortal://use-embed/ATTACHMENT?name=alice&service=AUDIO&identifier=song&mimeType=audio%2Fmpeg&fileName=song.mp3'
      ).kinds
    ).toEqual(['audio']);
    expect(
      commentPreviewMedia(
        'qortal://use-embed/ATTACHMENT?name=alice&service=FILE&identifier=notes&mimeType=application%2Fpdf&fileName=notes.pdf'
      ).kinds
    ).toEqual(['file']);
    expect(
      commentPreviewMedia(
        'qortal://use-embed/IMAGE?name=alice&identifier=gif-wave&service=IMAGE&mimeType=image%2Fgif&timestamp=1'
      ).kinds
    ).toEqual(['gif']);
  });

  it('drops the reply’s own Quitter link without guessing what it stands for', () => {
    expect(
      commentPreviewMedia('Vote qortal://APP/Torq/post/alice/reply-1', {
        name: 'alice',
        identifier: 'reply-1',
      })
    ).toEqual({ text: 'Vote', kinds: [] });
  });

  it('keeps a poll reply marked as a poll from its stored body', () => {
    expect(
      summarizeReplyBody({
        text: 'Vote qortal://APP/Torq/post/alice/reply-1',
        poll: { options: [{ id: 'a' }, { id: 'b' }] },
      }).mediaKinds
    ).toEqual(['poll']);
  });

  it('leaves ordinary links in the comment', () => {
    expect(commentPreviewMedia('See https://example.com/watch')).toEqual({
      text: 'See https://example.com/watch',
      kinds: [],
    });
  });
});

describe('summarizeReplyBody media', () => {
  it('strips an attachment link and records the video', () => {
    expect(
      summarizeReplyBody({ text: `Bugonia Trailer ${video}` })
    ).toEqual({
      text: 'Bugonia Trailer',
      mediaKinds: ['video'],
      isEncrypted: false,
    });
  });

  it('records a photo that sits beside written text', () => {
    expect(summarizeReplyBody({ text: 'Look', images: [{}] })).toEqual({
      text: 'Look',
      mediaKinds: ['image'],
      isEncrypted: false,
    });
  });
});
