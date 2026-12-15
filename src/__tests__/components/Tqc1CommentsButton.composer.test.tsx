import { describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';

vi.mock('qapp-core', () => ({}));
vi.mock('../../utils/olderComments', () => ({
  countOlderComments: vi.fn(async () => 0),
}));
vi.mock('../../utils/tqc1Qdn', () => ({
  countTqc1Comments: vi.fn(async () => 3),
  onTqc1ThreadChange: vi.fn(() => () => {}),
}));

import { Tqc1CommentsButton } from '../../components/tqc1/Tqc1CommentsButton';
import {
  ComposerConversationContext,
  PostThreadContext,
  type ComposerConversationChoice,
} from '../../hooks/usePostThread';

const SUBJECT = 'DOCUMENT:bob\nqshare_1_metadata';
const target = { subject: SUBJECT, subjectPublisher: 'Bob', title: 'Holiday' };

function renderInComposer(chosen: string | null) {
  const gone = vi.fn();
  const choice: ComposerConversationChoice = {
    chosen,
    choose: vi.fn(),
    shown: vi.fn(() => gone),
  };
  const view = render(
    <ComposerConversationContext.Provider value={choice}>
      <Tqc1CommentsButton target={target} />
    </ComposerConversationContext.Provider>
  );
  return { choice, gone, ...view };
}

describe('a card’s comment pill in the composer', () => {
  it('brings the card’s conversation into the post', async () => {
    const { choice, gone, unmount } = renderInComposer(null);
    const pill = await screen.findByRole('button', {
      name: 'Bring 3 comments into your post',
    });
    expect(pill).toHaveAttribute('aria-pressed', 'false');
    expect(choice.shown).toHaveBeenCalledWith(SUBJECT, 'Bob', false);
    fireEvent.click(pill);
    expect(choice.choose).toHaveBeenCalledWith({
      subject: SUBJECT,
      publisher: 'Bob',
    });
    // The card leaves the post: so does its conversation.
    unmount();
    expect(gone).toHaveBeenCalled();
  });

  it('leaves it out again', async () => {
    const { choice } = renderInComposer(SUBJECT);
    const pill = await screen.findByRole('button', {
      name: '3 comments come with your post. Leave them out',
    });
    expect(pill).toHaveAttribute('aria-pressed', 'true');
    fireEvent.click(pill);
    expect(choice.choose).toHaveBeenCalledWith(null);
  });
});

describe('a card in a post that carries its conversation', () => {
  it('leaves its comments to the post', async () => {
    render(
      <PostThreadContext.Provider value={SUBJECT}>
        <Tqc1CommentsButton target={target} />
      </PostThreadContext.Provider>
    );
    await waitFor(() => {
      expect(screen.queryByRole('button')).toBeNull();
    });
  });
});
