import { describe, expect, it } from 'vitest';
import {
  backgroundVideoPostContext,
  backgroundVideoStatusLabel,
  parkBackgroundVideo,
  type BackgroundVideo,
  type BackgroundVideoPost,
} from '../../utils/backgroundVideos';

const sunset = {
  name: 'alice',
  service: 'VIDEO',
  identifier: 'sunset',
  title: 'Sunset',
};

describe('background videos', () => {
  it('stacks newest videos first and keeps a single copy of each file', () => {
    let parked: BackgroundVideo[] = [];
    parked = parkBackgroundVideo(parked, sunset);
    parked = parkBackgroundVideo(parked, {
      ...sunset,
      identifier: 'waves',
      title: 'Waves',
    });
    parked = parkBackgroundVideo(parked, { ...sunset, title: 'Sunset again' });

    expect(parked.map((video) => video.title)).toEqual([
      'Sunset again',
      'Waves',
    ]);
    expect(parked[0].id).toBe('VIDEO:alice:sunset');
  });

  it('keeps the post when the same video is parked again', () => {
    const post: BackgroundVideoPost = {
      text: 'Hello from the pier',
      likeIdentifier: 'post-1',
      authorName: 'alice',
      replyToIdentifier: 'post-1',
      replyToName: 'alice',
      service: 'DOCUMENT',
    };
    let parked: BackgroundVideo[] = [];
    parked = parkBackgroundVideo(parked, { ...sunset, post });
    parked = parkBackgroundVideo(parked, sunset);
    expect(parked[0].post?.text).toBe('Hello from the pier');
    parked = parkBackgroundVideo(parked, {
      ...sunset,
      post: { ...post, text: 'Updated' },
    });
    expect(parked[0].post?.text).toBe('Updated');
  });

  it('uses the original author for a reposted video', () => {
    const context = backgroundVideoPostContext({
      qortalMetadata: {
        name: 'bob',
        identifier: 'repost-1',
        service: 'DOCUMENT',
        created: 10,
      },
      reposterName: 'bob',
      data: {
        text: 'Look at this',
        repostMetadata: {
          originalPostName: 'alice',
          originalPostIdentifier: 'post-1',
          originalPostService: 'DOCUMENT',
        },
      },
    });
    expect(context.authorName).toBe('alice');
    expect(context.likeIdentifier).toBe('post-1');
    expect(context.replyToName).toBe('bob');
    expect(context.text).toBe('Look at this');
  });

  it('describes fetch progress and a paused ready video', () => {
    expect(backgroundVideoStatusLabel('SEARCHING', 0)).toBe('Fetching…');
    expect(backgroundVideoStatusLabel('DOWNLOADING', 42.2)).toBe('Fetching 42%');
    expect(backgroundVideoStatusLabel('READY', 100)).toBe('Ready to play');
  });
});
