import { describe, it, expect, vi, beforeEach } from 'vitest';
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
import { followedUsersAtom } from '../../state/global/follows';
import { createTestStore, jotaiWrapper } from '../../test/jotaiTestHelpers';

const qortalRequestMock = vi.fn();

function typeMention(text: string) {
  const editor = screen.getByTestId('new-post-composer');
  editor.textContent = text;
  fireEvent.input(editor);
}

describe('NewPostInput mention menu', () => {
  beforeEach(() => {
    qortalRequestMock.mockReset();
    qortalRequestMock.mockResolvedValue([
      { name: 'Qortal' },
      { name: 'Qortal Justin' },
      { name: 'QortalHub' },
    ]);
    (global as any).qortalRequest = qortalRequestMock;
  });

  it('shows a comprehensive dropdown including spaced names like Qortal Justin', async () => {
    const store = createTestStore([
      [
        followedUsersAtom,
        [
          {
            userName: 'Qortal Justin',
            followIdentifier: 'follow-1',
            timestamp: 1,
          },
        ],
      ],
    ]);
    const Wrapper = jotaiWrapper(store);

    render(
      <Wrapper>
        <ThemeProvider theme={createTheme({ palette: { mode: 'dark' } })}>
          <NewPostInput userName="alice" />
        </ThemeProvider>
      </Wrapper>
    );

    typeMention('@Qortal');

    expect(
      await screen.findByRole('listbox', { name: 'Mention suggestions' })
    ).toBeInTheDocument();
    expect(
      await screen.findByRole('option', { name: /Qortal Justin/i })
    ).toBeInTheDocument();
    expect(screen.getByText('Following')).toBeInTheDocument();
    expect(screen.getByAltText('Qortal Justin avatar')).toHaveAttribute(
      'src',
      '/arbitrary/THUMBNAIL/Qortal%20Justin/qortal_avatar?async=true'
    );
    expect(qortalRequestMock).toHaveBeenCalledWith(
      expect.objectContaining({
        action: 'SEARCH_NAMES',
        query: 'Qortal',
        prefix: false,
      })
    );
  });
});
