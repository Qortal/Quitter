import { describe, it, expect, vi, beforeEach } from 'vitest';

vi.mock('../../utils/subwireLinks', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../../utils/subwireLinks')>()),
  fetchSubwireArticle: vi.fn(),
}));
vi.mock('../../utils/tqe1', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../../utils/tqe1')>()),
  loadEmbedCard: vi.fn(async () => null),
}));

import {
  conversationLinks,
  linkConversation,
  linkConversationNow,
  mayCarryLinkConversation,
} from '../../utils/linkConversation';
import { fetchSubwireArticle } from '../../utils/subwireLinks';
import { loadEmbedCard } from '../../utils/tqe1';

const FILM =
  'qortal://APP/Q-Tube/title/DOCUMENT/Simon%20James/qtube_vid_project-hail-mary-2026_ryTGo2_metadata';
const FILM_SUBJECT =
  'DOCUMENT:simon james\nqtube_vid_project-hail-mary-2026_ryTGo2_metadata';
const VIDEO = 'qortal://APP/Q-Tube/video/Alice/qtube_vid_hello_abc_metadata';
const ARTICLE_ID = '7l1NGsWiY0SgPb-FJVWQM-T60ZadsfPsbLTh-iDS5k7c0Zb2LmEB-v1';
const ARTICLE = `qortal://APP/GsB/publication/Simon%20James/${ARTICLE_ID}`;
const ARTICLE_SUBJECT = `DOCUMENT:simon james\n${ARTICLE_ID}`;
const BLOG = 'qortal://APP/Q-Blog/Bob/blog/qblog_post_holiday';

const post = (text: string, extra: Record<string, unknown> = {}) => ({
  text,
  name: 'Alice',
  timestamp: 1,
  ...extra,
});

const preview = (groupId: number | null) =>
  ({ title: 'Q-Weather', groupId }) as Awaited<
    ReturnType<typeof fetchSubwireArticle>
  >;

describe('a post’s links bring their conversation in', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    vi.mocked(fetchSubwireArticle).mockResolvedValue(preview(null));
  });

  it('only for a public first post that names no conversation', () => {
    expect(mayCarryLinkConversation(post(FILM))).toBe(true);
    expect(mayCarryLinkConversation(post(FILM, { groupId: 4 }))).toBe(false);
    expect(mayCarryLinkConversation(post(FILM, { location: 'reply' }))).toBe(
      false
    );
    expect(mayCarryLinkConversation(post(FILM, { repostMetadata: {} }))).toBe(
      false
    );
    // Its writer left the comments out, or named them already.
    expect(mayCarryLinkConversation(post(FILM, { conversation: null }))).toBe(
      false
    );
    expect(
      mayCarryLinkConversation(post(FILM, { conversation: { subject: 'x' } }))
    ).toBe(false);
  });

  it('lists the links as written, each once, without plain ones', () => {
    expect(
      conversationLinks(
        post(`See ${BLOG}. And ${FILM}, then ${BLOG} again and ${VIDEO}`, {
          plainLinks: [VIDEO],
        })
      )
    ).toEqual([BLOG, FILM]);
  });

  it('knows a Q-Tube film’s thread from its link alone', () => {
    expect(linkConversationNow(post(`Watch ${FILM}`))).toEqual({
      subject: FILM_SUBJECT,
      publisher: 'Simon James',
    });
  });

  it('leaves a Q-Tube video’s comments to the post’s video card', async () => {
    expect(linkConversationNow(post(`Watch ${VIDEO}`))).toBeNull();
    expect(await linkConversation(post(`Watch ${VIDEO} or ${FILM}`))).toEqual({
      subject: FILM_SUBJECT,
      publisher: 'Simon James',
    });
  });

  it('brings in a public SubWire article’s comments, from a test copy too', async () => {
    const data = post(`Testing ${ARTICLE}`);
    expect(linkConversationNow(data)).toBeUndefined();
    expect(await linkConversation(data)).toEqual({
      subject: ARTICLE_SUBJECT,
      publisher: 'Simon James',
    });
  });

  it('skips a group article, whose comments would be public', async () => {
    vi.mocked(fetchSubwireArticle).mockResolvedValueOnce(preview(12));
    expect(await linkConversation(post(`${ARTICLE} and ${FILM}`))).toEqual({
      subject: FILM_SUBJECT,
      publisher: 'Simon James',
    });
  });

  it('uses another app’s card when its manifest names comments', async () => {
    vi.mocked(loadEmbedCard).mockResolvedValueOnce({
      comments: {
        subject: 'DOCUMENT:bob\nqblog_post_holiday',
        subjectPublisher: 'Bob',
      },
    } as Awaited<ReturnType<typeof loadEmbedCard>>);
    expect(await linkConversation(post(`Read ${BLOG}`))).toEqual({
      subject: 'DOCUMENT:bob\nqblog_post_holiday',
      publisher: 'Bob',
    });
  });

  it('never takes a thread from a link to a post here', async () => {
    const data = post(
      'Look qortal://APP/Torq/post/Bob/MhNiRYdzkaP9dz-kX47dT-abc-v1'
    );
    expect(await linkConversation(data)).toBeNull();
    expect(loadEmbedCard).not.toHaveBeenCalled();
  });

  it('brings nothing in for a post whose writer left it out', async () => {
    expect(
      await linkConversation(post(`Testing ${ARTICLE}`, { conversation: null }))
    ).toBeNull();
    expect(fetchSubwireArticle).not.toHaveBeenCalled();
  });
});
