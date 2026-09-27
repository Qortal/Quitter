import { describe, it, expect, vi, beforeEach } from 'vitest';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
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

  it('stops searching and highlights the name after it is chosen', async () => {
    const Wrapper = jotaiWrapper(createTestStore());

    render(
      <Wrapper>
        <ThemeProvider theme={createTheme({ palette: { mode: 'dark' } })}>
          <NewPostInput userName="alice" />
        </ThemeProvider>
      </Wrapper>
    );

    typeMention('@Qor');
    const options = await screen.findAllByRole('option');
    const qortal = options.find(
      (option) => option.textContent?.split('@').pop()?.trim() === 'Qortal'
    );
    expect(qortal).toBeTruthy();

    const editor = screen.getByTestId('new-post-composer');
    const typed = editor.firstChild as Text;
    const range = document.createRange();
    range.setStart(typed, typed.textContent?.length || 0);
    range.collapse(true);
    const selection = window.getSelection()!;
    selection.removeAllRanges();
    selection.addRange(range);

    const callsBefore = qortalRequestMock.mock.calls.length;
    fireEvent.mouseDown(qortal!);

    expect(editor.querySelector('.mention')?.textContent).toBe('@Qortal');
    expect(
      screen.queryByRole('listbox', { name: 'Mention suggestions' })
    ).not.toBeInTheDocument();

    const tail = editor.querySelector('.mention')?.nextSibling as Text;
    tail.textContent = ' hello there';
    range.setStart(tail, tail.textContent.length);
    range.collapse(true);
    selection.removeAllRanges();
    selection.addRange(range);
    fireEvent.input(editor);

    await new Promise((resolve) => setTimeout(resolve, 400));
    expect(qortalRequestMock).toHaveBeenCalledTimes(callsBefore);
    expect(
      screen.queryByRole('listbox', { name: 'Mention suggestions' })
    ).not.toBeInTheDocument();
  });

  it('highlights a finished hashtag in the composer', async () => {
    const Wrapper = jotaiWrapper(createTestStore());

    render(
      <Wrapper>
        <ThemeProvider theme={createTheme()}>
          <NewPostInput userName="alice" />
        </ThemeProvider>
      </Wrapper>
    );

    const editor = screen.getByTestId('new-post-composer');
    editor.textContent = 'see #torq next';
    const text = editor.firstChild as Text;
    const range = document.createRange();
    range.setStart(text, 'see #torq '.length);
    range.collapse(true);
    const selection = window.getSelection()!;
    selection.removeAllRanges();
    selection.addRange(range);
    fireEvent.input(editor);

    await waitFor(() => {
      expect(editor.querySelector('.hashtag')?.textContent).toBe('#torq');
    });
    expect(editor.textContent).toBe('see #torq next');
  });
});
