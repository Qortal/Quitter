import { describe, expect, it } from 'vitest';
import type { ReplyPreview } from '../../hooks/replyThread';
import {
  applyEditToReplyPreviews,
  applyOptimisticEdit,
  clearOptimisticEdit,
  editableContentFromShown,
  optimisticEditFromContent,
  saveOptimisticEdit,
} from '../../utils/optimisticEdit';

const existing = {
  text: 'Old reply',
  timestamp: 10,
  name: 'bob',
  location: { name: 'alice', identifier: 'POST_1', service: 'DOCUMENT' },
  encryptedContent: 'cipher',
  images: [{ src: 'data:image/png;base64,old' }],
  poll: { question: 'Q', options: ['a', 'b'] },
};

describe('optimistic edits', () => {
  it('shows the new reply body immediately and drops the previous encrypt shell', () => {
    const next = optimisticEditFromContent(existing, {
      text: 'Updated reply',
      media: [{ type: 'image', preview: 'blob:new-photo' }],
      richText: '<p>Updated reply</p>',
    });

    const shown = next as typeof existing & { richText?: string };
    expect(shown.text).toBe('Updated reply');
    expect(shown.location).toEqual(existing.location);
    expect(shown.encryptedContent).toBeUndefined();
    expect(shown.images).toEqual([{ src: 'blob:new-photo' }]);
    expect(shown.poll).toBeUndefined();
    expect(shown.richText).toBe('<p>Updated reply</p>');
  });

  it('carries formatting under a card embed and drops it when removed', () => {
    const withAfter = optimisticEditFromContent(existing, {
      text: 'Lead',
      media: [],
      richTextAfter: 'Under the <i>card</i>',
    }) as typeof existing & { richTextAfter?: string };
    expect(withAfter.richTextAfter).toBe('Under the <i>card</i>');

    const cleared = optimisticEditFromContent(withAfter, {
      text: 'Lead',
      media: [],
    }) as typeof existing & { richTextAfter?: string };
    expect('richTextAfter' in cleared).toBe(false);
  });

  it('reopens every field an optimistic edit shows', () => {
    // Reopening a group post reads the card's body back into the composer.
    // A field the edit writes but reopening skips is deleted on the next
    // save, which is how the formatting under a card got lost.
    const gif = {
      identifier: 'gif-dance',
      libraryGif: true,
      mimeType: 'image/gif',
      name: 'GIFs',
      service: 'IMAGE',
      timestamp: 1,
    };
    const shown = optimisticEditFromContent(
      {},
      {
        text: 'Lead',
        richText: '<b>Lead</b>',
        richTextAfter: 'Under the <i>card</i>',
        poll: { options: [{ id: 'a', text: 'Yes' }, { id: 'b', text: 'No' }] },
        plainLinks: ['qortal://APP/Q-Tube/video/Alice/vid'],
        media: [
          { type: 'image', preview: 'blob:photo' },
          { type: 'video', existingVideo: { identifier: 'vid' } },
          { type: 'gif', libraryGif: gif },
          { existingAttachment: { identifier: 'file-1' } },
        ],
      }
    ) as Record<string, unknown>;

    const reopened = editableContentFromShown(shown);

    const written = Object.keys(shown).filter((key) => key !== 'timestamp');
    expect(written.sort()).toEqual(Object.keys(reopened).sort());
    expect(reopened.richTextAfter).toBe('Under the <i>card</i>');
    expect(reopened.richText).toBe('<b>Lead</b>');
  });

  it('replaces a card that already has text, including a shorter edit', () => {
    const post = {
      data: existing,
      qortalMetadata: { name: 'bob', identifier: 'REPLY_1', updated: 1 },
    };
    const edits = saveOptimisticEdit(
      {},
      'bob',
      'REPLY_1',
      optimisticEditFromContent(existing, { text: 'Short', media: [] })
    );

    const shown = applyOptimisticEdit(post, edits);
    expect(shown.data.text).toBe('Short');
    expect(shown.data.images).toBeUndefined();
    expect(shown.qortalMetadata.updated).toBeGreaterThan(1);
    expect(applyOptimisticEdit(post, {})).toBe(post);
  });

  it('keeps the encrypted source when the visible body is replaced', () => {
    const source = { text: '', encryptedContent: 'cipher', groupId: 4 };
    const first = saveOptimisticEdit(
      {},
      'bob',
      'REPLY_1',
      { text: 'New' },
      {
        encryptedSource: source,
      }
    );
    const next = saveOptimisticEdit(first, 'bob', 'REPLY_1', {
      text: 'New',
      images: [{ src: 'abc' }],
    });
    expect(next['bob::REPLY_1']?.encryptedSource).toEqual(source);
    expect(next['bob::REPLY_1']?.data.images).toEqual([{ src: 'abc' }]);
  });

  it('puts the previous body back when the edit is cleared', () => {
    const edits = saveOptimisticEdit({}, 'bob', 'REPLY_1', { text: 'Short' });
    expect(clearOptimisticEdit(edits, 'bob', 'REPLY_1')).toEqual({});
    expect(clearOptimisticEdit(edits, 'bob', 'OTHER')).toBe(edits);
  });

  it('updates hover text even when the new comment is shorter', () => {
    const comment: ReplyPreview = {
      identifier: 'REPLY_1',
      userName: 'bob',
      timestamp: 10,
      text: 'A much longer previous comment',
      isEncrypted: false,
      replies: [],
    };
    const edits = saveOptimisticEdit({}, 'bob', 'REPLY_1', {
      text: 'Tiny',
    });

    const comments = [comment];
    expect(applyEditToReplyPreviews(comments, edits)[0]?.text).toBe('Tiny');
    expect(applyEditToReplyPreviews(comments, {})).toBe(comments);
  });
});
