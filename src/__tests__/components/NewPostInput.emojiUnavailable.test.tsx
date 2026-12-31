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

vi.mock('emoji-picker-react', () => {
  throw new Error('offline');
});

import { NewPostInput } from '../../components/NewPostInput';
import { createTestStore, jotaiWrapper } from '../../test/jotaiTestHelpers';

function renderComposer(isReplying = false) {
  const Wrapper = jotaiWrapper(createTestStore());
  return render(
    <Wrapper>
      <ThemeProvider theme={createTheme()}>
        <NewPostInput userName="alice" isReplying={isReplying} />
      </ThemeProvider>
    </Wrapper>
  );
}

describe('NewPostInput emoji picker download', () => {
  it('keeps the composer when the picker cannot load', async () => {
    renderComposer();
    const editor = screen.getByTestId('new-post-composer');
    editor.focus();

    fireEvent.pointerDown(screen.getByTitle('Add emoji'));

    expect(
      await screen.findByText(
        "The full emoji list couldn't load.",
        {},
        { timeout: 5000 }
      )
    ).toBeInTheDocument();
    expect(screen.getByTestId('new-post-composer')).toBeInTheDocument();

    // Common emoji are still on offer.
    fireEvent.click(screen.getByRole('button', { name: '👍' }));
    expect(screen.getByTestId('new-post-composer')).toHaveTextContent('👍');
  });
});
