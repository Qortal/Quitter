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

import { NewPostInput } from '../../components/NewPostInput';
import { createTestStore, jotaiWrapper } from '../../test/jotaiTestHelpers';

function renderComposer(
  onPost: (content: unknown) => void = vi.fn()
) {
  const Wrapper = jotaiWrapper(createTestStore());
  return render(
    <Wrapper>
      <ThemeProvider theme={createTheme()}>
        <NewPostInput userName="alice" onPost={onPost} />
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
});
