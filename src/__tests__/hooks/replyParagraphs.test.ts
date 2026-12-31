import { describe, expect, it } from 'vitest';
import { createOptimisticReply } from '../../state/global/optimisticReplies';
import {
  overlayRecognizedReplies,
  seededReplyPost,
  summarizeReplyBody,
  toOptimisticConversationPost,
} from '../../hooks/replyThread';

const WRITTEN =
  'First paragraph about @{Simon James}.\n\nSecond paragraph.\n\nThird.';

describe('reply paragraphs', () => {
  it('keeps the paragraphs of a just-sent reply on its thread card', () => {
    const reply = createOptimisticReply({
      parentId: 'POST_1',
      userName: 'alice',
      text: WRITTEN,
    });
    // The feed's comment preview stays on one line.
    expect(reply.text).toBe(
      'First paragraph about @Simon James. Second paragraph. Third.'
    );
    // The card in the thread shows what was written.
    const card = toOptimisticConversationPost(reply);
    expect(card.data.text).toBe(WRITTEN);
  });

  it('shows the written paragraphs when the sent reply overlays the thread', () => {
    const reply = createOptimisticReply({
      parentId: 'POST_1',
      userName: 'alice',
      text: WRITTEN,
    });
    const [card] = overlayRecognizedReplies([], 'POST_1', [reply]);
    expect((card as { data: { text: string } }).data.text).toBe(WRITTEN);
  });

  it('keeps paragraphs when a hover preview stands in for a reply body', () => {
    const summary = summarizeReplyBody({ text: WRITTEN });
    expect(summary.text).not.toContain('\n');
    expect(summary.body).toBe(WRITTEN);

    const seeded = seededReplyPost(
      {
        identifier: 'reply-1',
        userName: 'alice',
        timestamp: 1,
        text: summary.text,
        body: summary.body,
        isEncrypted: false,
        replies: [],
      },
      'POST_1'
    );
    expect(seeded.data.text).toBe(WRITTEN);
  });

  it('adds no body when the reply is already one line', () => {
    expect(summarizeReplyBody({ text: 'Just one line' }).body).toBeUndefined();
    const signature = 'A'.repeat(20) + '1'.repeat(40) + 'b'.repeat(28);
    expect(
      summarizeReplyBody({ text: 'Loved it', superLike: { signature } })
        .superLikeSignature
    ).toBe(signature);
    expect(
      createOptimisticReply({ parentId: 'P', userName: 'a', text: 'One line' })
        .body
    ).toBe('One line');
  });
});
