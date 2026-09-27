import { describe, it, expect, vi } from 'vitest';
import { fireEvent, render, screen } from '@testing-library/react';
import { ThemeProvider, createTheme } from '@mui/material/styles';

vi.mock('qapp-core', () => ({
  showError: vi.fn(),
  showSuccess: vi.fn(),
}));

vi.mock('../../hooks/useMediaInfo', () => ({
  useMediaInfo: () => ({ isHEVC: () => false }),
}));

vi.mock('../../hooks/useVideoMetadata', () => ({
  useVideoMetadata: () => ({ videosWithMetadata: [], isLoading: false }),
}));

import { isAnonVoteKey } from '../../utils/anonPoll';
import { NewPostInput } from '../../components/NewPostInput';
import { createTestStore, jotaiWrapper } from '../../test/jotaiTestHelpers';

function renderComposer(
  onPost: (content: unknown) => void = vi.fn(),
  isReplying = false
) {
  const Wrapper = jotaiWrapper(createTestStore());
  return render(
    <Wrapper>
      <ThemeProvider theme={createTheme()}>
        <NewPostInput userName="alice" onPost={onPost} isReplying={isReplying} />
      </ThemeProvider>
    </Wrapper>
  );
}

describe('NewPostInput poll', () => {
  it('creates a poll and enables posting once two choices are filled', async () => {
    const onPost = vi.fn();
    renderComposer(onPost);

    fireEvent.click(screen.getByTitle('Add poll'));
    const first = screen.getByLabelText('Poll option 1');
    const second = screen.getByLabelText('Poll option 2');
    fireEvent.change(first, { target: { value: 'Coffee' } });
    fireEvent.change(second, { target: { value: 'Tea' } });

    const postButton = screen.getByRole('button', { name: 'Post' });
    expect(postButton).not.toBeDisabled();
    fireEvent.click(postButton);

    expect(onPost).toHaveBeenCalledWith(
      expect.objectContaining({
        poll: {
          options: [
            { id: 'opt_1', text: 'Coffee' },
            { id: 'opt_2', text: 'Tea' },
          ],
        },
      })
    );
  });

  it('creates a poll in a reply, including a reply to a reply', () => {
    const onPost = vi.fn();
    renderComposer(onPost, true);

    fireEvent.click(screen.getByRole('button', { name: 'Add poll' }));
    fireEvent.change(screen.getByLabelText('Poll option 1'), {
      target: { value: 'Yes' },
    });
    fireEvent.change(screen.getByLabelText('Poll option 2'), {
      target: { value: 'No' },
    });
    fireEvent.click(screen.getByRole('button', { name: 'Post' }));

    expect(onPost).toHaveBeenCalledWith(
      expect.objectContaining({
        poll: {
          options: [
            { id: 'opt_1', text: 'Yes' },
            { id: 'opt_2', text: 'No' },
          ],
        },
      })
    );
  });

  it('publishes an anon poll with a vote key', () => {
    const onPost = vi.fn();
    renderComposer(onPost);

    fireEvent.click(screen.getByTitle('Add poll'));
    fireEvent.click(screen.getByRole('checkbox', { name: 'Anon Poll' }));
    fireEvent.change(screen.getByLabelText('Poll option 1'), {
      target: { value: 'Coffee' },
    });
    fireEvent.change(screen.getByLabelText('Poll option 2'), {
      target: { value: 'Tea' },
    });
    fireEvent.click(screen.getByRole('button', { name: 'Post' }));

    const content = onPost.mock.calls[0][0] as {
      poll: { anonymous?: boolean; voteKey?: string; options: unknown[] };
    };
    expect(content.poll.anonymous).toBe(true);
    expect(isAnonVoteKey(content.poll.voteKey)).toBe(true);
    expect(content.poll.options).toEqual([
      { id: 'opt_1', text: 'Coffee' },
      { id: 'opt_2', text: 'Tea' },
    ]);
  });
});
