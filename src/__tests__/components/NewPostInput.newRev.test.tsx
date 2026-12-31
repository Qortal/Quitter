import { beforeEach, describe, expect, it, vi } from 'vitest';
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

vi.mock('../../hooks/useRevDraftSummary', () => ({
  useRevDraftSummary: vi.fn(() => null),
}));

import { NewPostInput } from '../../components/NewPostInput';
import { useRevDraftSummary } from '../../hooks/useRevDraftSummary';
import { revEditorOpenAtom } from '../../state/global/revs';
import { createTestStore, jotaiWrapper } from '../../test/jotaiTestHelpers';

function renderComposer(newRevPlus: boolean) {
  const store = createTestStore();
  const Wrapper = jotaiWrapper(store);
  render(
    <Wrapper>
      <ThemeProvider theme={createTheme()}>
        <NewPostInput userName="viewer" newRevPlus={newRevPlus} />
      </ThemeProvider>
    </Wrapper>
  );
  return store;
}

describe('NewPostInput’s + for a new Rev', () => {
  beforeEach(() => {
    vi.mocked(useRevDraftSummary).mockReturnValue(null);
  });

  it('opens the Rev editor from your avatar, and leaves the post alone', () => {
    const store = renderComposer(true);
    const composer = screen.getByTestId('new-post-composer');
    const plus = screen.getByRole('button', { name: 'New Rev' });
    expect(plus).not.toHaveAttribute('data-draft');

    fireEvent.pointerDown(plus);
    fireEvent.click(plus);
    expect(store.get(revEditorOpenAtom)).toBe(true);
    expect(composer).not.toHaveFocus();
    expect(useRevDraftSummary).toHaveBeenCalledWith('viewer');
  });

  it('says when it opens your draft', () => {
    vi.mocked(useRevDraftSummary).mockReturnValue({
      count: 2,
      updatedAt: Date.now(),
    });
    renderComposer(true);
    expect(
      screen.getByRole('button', { name: 'New Rev (opens your draft)' })
    ).toHaveAttribute('data-draft');
  });

  it('is not there unless Home asks for it', () => {
    renderComposer(false);
    expect(screen.queryByTestId('composer-new-rev')).toBeNull();
  });
});
