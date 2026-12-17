import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('qapp-core', () => ({}));
vi.mock('../../utils/olderComments', async (importOriginal) => {
  const actual =
    await importOriginal<typeof import('../../utils/olderComments')>();
  return {
    ...actual,
    loadOlderComments: vi.fn(),
    fetchOlderTexts: vi.fn(),
  };
});
vi.mock('../../utils/qtubeStats', async (importOriginal) => {
  const actual =
    await importOriginal<typeof import('../../utils/qtubeStats')>();
  return {
    ...actual,
    loadQTubeSuperLikers: vi.fn(),
    loadQTubeSuperLikeMessage: vi.fn(),
  };
});
vi.mock('../../utils/qtubeSubjects', () => ({
  qtubeSubjectItem: vi.fn(async () => ({
    kind: 'video',
    link: LINK,
    title: 'Jason Crowe',
    video: { name: CHANNEL, identifier: VIDEO },
  })),
  qtubeSubjectLabel: () => 'On “Jason Crowe” on Q-Tube',
}));

import {
  buildDescription,
  commentIdentifier,
  foreignParentKey,
  nameKey,
  subjectIdentifier,
  threadKey,
  tqc1Subjects,
  type Tqc1Row,
} from '../../utils/tqc1';
import { resetTqc1Cache } from '../../utils/tqc1Qdn';
import {
  fetchBroughtReplyPublish,
  fetchTqc1ReplyPublish,
  rememberConversationRoot,
  resetTqc1Replies,
  tqc1CommentAbout,
  tqc1RepliesUnder,
} from '../../utils/tqc1Replies';
import {
  fetchOlderTexts,
  loadOlderComments,
  threadQTubeRows,
} from '../../utils/olderComments';
import {
  loadQTubeSuperLikeMessage,
  loadQTubeSuperLikers,
} from '../../utils/qtubeStats';
import { fetchPublishJson } from '../../utils/fetchPublishJson';
import {
  resetReplyAncestryCache,
  walkReplyAncestry,
} from '../../utils/replyAncestry';

const CHANNEL = 'Stonecrow';
const VIDEO = 'qtube_vid_jason-crowe_abc123_metadata';
const LINK = `qortal://APP/Q-Tube/video/${CHANNEL}/${VIDEO}`;
const PREFIX = `qc_v1_qtube_${'h'.repeat(20)}_`;
const OLDER = `${PREFIX}base_AAAAAAA`;
const OLDER_ANSWER = `${PREFIX}reply_AAAAAA_BBBBBBB`;
const SUPER_LIKE = `qtube_superlike_${'h'.repeat(20)}_SLxxxx1`;
const SUBJECT = tqc1Subjects.qdn('DOCUMENT', CHANNEL, VIDEO);

let rows: Tqc1Row[] = [];
const qortalRequest = vi.fn(async (request: Record<string, unknown>) => {
  if (request.action === 'SEARCH_QDN_RESOURCES') {
    const prefix = String(request.identifier);
    return rows.filter((row) => row.identifier.startsWith(prefix));
  }
  throw new Error(`unexpected ${String(request.action)}`);
});

const olderTexts: Record<string, string> = {
  [OLDER]: 'First!',
  [OLDER_ANSWER]: 'Agreed',
};

/** The video's thread: its subject record and these comments. */
async function thread(
  comments: Array<{ name: string; P: string; C: string; to: string }>
) {
  const S = await threadKey(SUBJECT);
  rows = [
    {
      name: 'cy',
      identifier: subjectIdentifier(S),
      created: 1,
      size: 120,
      metadata: { description: `~tqc1~~s~\n${SUBJECT}` },
    },
  ];
  const made: Record<string, string> = {};
  let created = 2000;
  for (const { name, P, C, to } of comments) {
    const identifier = commentIdentifier(S, P, C);
    made[name] = identifier;
    rows.push({
      name,
      identifier,
      created: (created += 100),
      size: 120,
      metadata: {
        description: buildDescription({
          app: 'Q-Tube',
          answersKey: await nameKey(to),
          text: `${name} says hi`,
        }),
      },
    });
  }
  return made;
}

/** The chain from the first post down, as a reply's page walks it. */
async function chainOf(name: string, identifier: string) {
  const walked = await walkReplyAncestry({ name, identifier }, (ref) =>
    fetchPublishJson(ref)
  );
  return walked?.chain.map((node) => node.identifier);
}

beforeEach(() => {
  rows = [];
  qortalRequest.mockClear();
  vi.stubGlobal('qortalRequest', qortalRequest);
  resetTqc1Cache();
  resetTqc1Replies();
  resetReplyAncestryCache();
  vi.mocked(loadOlderComments).mockResolvedValue(
    threadQTubeRows(
      [
        { name: 'bob', identifier: OLDER, created: 1000 },
        { name: 'carol', identifier: OLDER_ANSWER, created: 1100 },
      ],
      PREFIX
    )
  );
  vi.mocked(fetchOlderTexts).mockImplementation(async (comments) => {
    const texts = new Map<string, string>();
    for (const comment of comments) {
      const text = olderTexts[comment.identifier];
      if (text) texts.set(`${comment.name}|${comment.identifier}`, text);
    }
    return texts;
  });
  vi.mocked(loadQTubeSuperLikers).mockResolvedValue([
    { name: 'Simon', identifier: SUPER_LIKE, amount: 5, created: 1200 },
  ]);
  vi.mocked(loadQTubeSuperLikeMessage).mockResolvedValue('');
});

afterEach(() => {
  vi.unstubAllGlobals();
});

describe('a comment on a Q-Tube video, opened from an alert', () => {
  it('shows under the SuperLike it answers, with the video at the top', async () => {
    const key = await foreignParentKey('BLOG_COMMENT', 'Simon', SUPER_LIKE);
    const { channel } = await thread([
      { name: 'channel', P: key, C: 'thanks000000', to: 'Simon' },
    ]);

    const read = await fetchTqc1ReplyPublish({
      name: 'channel',
      identifier: channel,
    });
    // The video shows once, at the top, not with the answer.
    expect(read.resource?.data).toEqual({
      text: 'channel says hi',
      timestamp: 2100,
      name: 'channel',
      app: 'Q-Tube',
      // Its label opens the video, by its channel's name as registered.
      appLink: LINK,
      location: {
        name: 'Simon',
        identifier: SUPER_LIKE,
        service: 'BLOG_COMMENT',
      },
    });
    await expect(
      tqc1CommentAbout({ name: 'channel', identifier: channel })
    ).resolves.toBe('On “Jason Crowe” on Q-Tube');

    const like = await fetchBroughtReplyPublish({
      name: 'Simon',
      identifier: SUPER_LIKE,
    });
    expect(like.resource?.data).toEqual({
      text: LINK,
      timestamp: 1200,
      name: 'Simon',
      app: 'Q-Tube',
      appLink: LINK,
      videos: [
        {
          name: CHANNEL,
          identifier: VIDEO,
          service: 'DOCUMENT',
          display: 'card',
        },
      ],
      qtubeSuperLike: { amount: 5, to: CHANNEL },
    });
    expect(await chainOf('channel', channel)).toEqual([SUPER_LIKE, channel]);
  });

  it('goes on up to a post that lists the SuperLike, when one is known', async () => {
    const key = await foreignParentKey('BLOG_COMMENT', 'Simon', SUPER_LIKE);
    const { channel } = await thread([
      { name: 'channel', P: key, C: 'thanks000000', to: 'Simon' },
    ]);
    rememberConversationRoot('Alice', 'q-post-video-v1', {
      subject: SUBJECT,
      publisher: CHANNEL,
    });
    expect(
      (await tqc1RepliesUnder('q-post-video-v1')).map((r) => r.identifier)
    ).toContain(SUPER_LIKE);

    await fetchTqc1ReplyPublish({ name: 'channel', identifier: channel });
    const like = await fetchBroughtReplyPublish({
      name: 'Simon',
      identifier: SUPER_LIKE,
    });
    // The post shows the video: the SuperLike doesn't again.
    expect(like.resource?.data).toMatchObject({
      text: '',
      location: {
        name: 'Alice',
        identifier: 'q-post-video-v1',
        service: 'DOCUMENT',
      },
    });
    expect(like.resource?.data).not.toHaveProperty('videos');
  });

  it('goes up through Q-Tube’s older comments to the first one', async () => {
    const key = await foreignParentKey('BLOG_COMMENT', 'carol', OLDER_ANSWER);
    const { dave } = await thread([
      { name: 'dave', P: key, C: 'dave00000000', to: 'carol' },
    ]);
    expect(await chainOf('dave', dave)).toEqual([OLDER, OLDER_ANSWER, dave]);

    const first = await fetchBroughtReplyPublish({
      name: 'bob',
      identifier: OLDER,
    });
    expect(first.resource?.data).toMatchObject({
      text: `First!\n\n${LINK}`,
      videos: [{ identifier: VIDEO }],
    });
    expect(first.resource?.data).not.toHaveProperty('location');
    const middle = await fetchBroughtReplyPublish({
      name: 'carol',
      identifier: OLDER_ANSWER,
    });
    expect(middle.resource?.data).toEqual({
      text: 'Agreed',
      timestamp: 1100,
      name: 'carol',
      app: 'Q-Tube',
      appLink: LINK,
      location: { name: 'bob', identifier: OLDER, service: 'BLOG_COMMENT' },
    });
  });

  it('goes up through comments in the thread, however deep', async () => {
    const key = await foreignParentKey('BLOG_COMMENT', 'Simon', SUPER_LIKE);
    const { dave, erin, fay } = await thread([
      { name: 'dave', P: key, C: 'dave00000000', to: 'Simon' },
      { name: 'erin', P: 'dave00000000', C: 'erin00000000', to: 'dave' },
      { name: 'fay', P: 'erin00000000', C: 'fay000000000', to: 'erin' },
    ]);
    expect(await chainOf('fay', fay)).toEqual([SUPER_LIKE, dave, erin, fay]);
    const read = await fetchTqc1ReplyPublish({ name: 'fay', identifier: fay });
    expect(read.resource?.data).toMatchObject({
      location: { name: 'erin', identifier: erin, service: 'COMMENT' },
    });
    expect(read.resource?.data).not.toHaveProperty('videos');
  });

  it('starts at a comment on the video itself, which shows the video', async () => {
    const { dave, erin } = await thread([
      { name: 'dave', P: '0', C: 'dave00000000', to: CHANNEL },
      { name: 'erin', P: 'dave00000000', C: 'erin00000000', to: 'dave' },
    ]);
    expect(await chainOf('erin', erin)).toEqual([dave, erin]);
    const top = await fetchTqc1ReplyPublish({ name: 'dave', identifier: dave });
    expect(top.resource?.data).toMatchObject({
      text: `dave says hi\n\n${LINK}`,
      videos: [{ identifier: VIDEO }],
    });
  });

  it('stays on its own, with the video, when what it answers is gone', async () => {
    const { dave } = await thread([
      { name: 'dave', P: 'abcdef123456', C: 'dave00000000', to: 'Simon' },
    ]);
    expect(await chainOf('dave', dave)).toEqual([dave]);
    const read = await fetchTqc1ReplyPublish({
      name: 'dave',
      identifier: dave,
    });
    expect(read.resource?.data).toMatchObject({
      text: `dave says hi\n\n${LINK}`,
      videos: [{ identifier: VIDEO }],
    });
    expect(read.resource?.data).not.toHaveProperty('location');
  });
});
