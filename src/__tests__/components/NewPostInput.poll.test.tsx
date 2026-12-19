import { describe, it, expect, vi, afterEach, beforeEach } from 'vitest';
import {
  act,
  fireEvent,
  render,
  screen,
  waitFor,
} from '@testing-library/react';
import { ThemeProvider, createTheme } from '@mui/material/styles';

const showError = vi.hoisted(() => vi.fn());
vi.mock('qapp-core', () => ({
  showError,
  showSuccess: vi.fn(),
  useGlobal: () => ({ auth: { name: 'alice', address: 'QAlice' } }),
}));

vi.mock('../../hooks/useMediaInfo', () => ({
  useMediaInfo: () => ({ isHEVC: () => false }),
}));

vi.mock('../../hooks/useVideoMetadata', () => ({
  useVideoMetadata: () => ({ videosWithMetadata: [], isLoading: false }),
}));

const holdElementAboveKeyboard = vi.hoisted(() =>
  vi.fn<(node: HTMLElement) => () => void>(() => vi.fn())
);
vi.mock('../../utils/pageScroll', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../../utils/pageScroll')>()),
  holdElementAboveKeyboard,
}));

// A picked photo becomes its file name, so each choice's photo is known.
vi.mock('../../utils/postQdn', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../../utils/postQdn')>()),
  compressImage: async (file: File) => file,
  fileToBase64: async (file: File) => btoa(file.name),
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
        <NewPostInput
          userName="alice"
          onPost={onPost}
          isReplying={isReplying}
        />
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

  it('holds the question back, with the reason, while the poll is incomplete', () => {
    const onPost = vi.fn();
    showError.mockClear();
    renderComposer(onPost);
    const field = screen.getByTestId('new-post-composer');
    field.textContent = 'Coffee or tea?';
    fireEvent.input(field);

    fireEvent.click(screen.getByTitle('Add poll'));
    fireEvent.change(screen.getByLabelText('Poll option 1'), {
      target: { value: 'Coffee' },
    });
    fireEvent.click(screen.getByRole('button', { name: 'Post' }));
    expect(onPost).not.toHaveBeenCalled();
    expect(showError).toHaveBeenCalledWith(
      'Give the poll at least 2 choices (words, a photo, or both), or take the poll off.'
    );

    fireEvent.change(screen.getByLabelText('Poll option 2'), {
      target: { value: ' coffee ' },
    });
    fireEvent.click(screen.getByRole('button', { name: 'Post' }));
    expect(onPost).not.toHaveBeenCalled();
    expect(showError).toHaveBeenLastCalledWith(
      'Two poll choices are the same. Change one or take it off.'
    );

    fireEvent.change(screen.getByLabelText('Poll option 2'), {
      target: { value: 'Tea' },
    });
    fireEvent.click(screen.getByRole('button', { name: 'Post' }));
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

  it('publishes a poll whose choices are photos with no words', async () => {
    const onPost = vi.fn();
    showError.mockClear();
    const { container } = renderComposer(onPost);
    const field = screen.getByTestId('new-post-composer');
    field.textContent = 'Which logo?';
    fireEvent.input(field);

    fireEvent.click(screen.getByTitle('Add poll'));
    const pick = async (choice: number, name: string) => {
      fireEvent.click(
        screen.getByRole('button', { name: `Add a photo to choice ${choice}` })
      );
      const input = container.querySelector<HTMLInputElement>(
        'input[type="file"][accept^="image"]'
      )!;
      fireEvent.change(input, {
        target: { files: [new File(['x'], name, { type: 'image/png' })] },
      });
      await waitFor(() =>
        expect(
          screen.queryByRole('button', {
            name: `Add a photo to choice ${choice}`,
          })
        ).not.toBeInTheDocument()
      );
    };
    await pick(1, 'a.png');
    await pick(2, 'b.png');
    fireEvent.click(screen.getByRole('button', { name: 'Post' }));

    expect(showError).not.toHaveBeenCalled();
    expect(onPost).toHaveBeenCalledWith(
      expect.objectContaining({
        poll: {
          options: [
            { id: 'opt_1', text: '', image: { src: btoa('a.png') } },
            { id: 'opt_2', text: '', image: { src: btoa('b.png') } },
          ],
        },
      })
    );
  });

  it('publishes who can vote and minter weight with the poll', async () => {
    const onPost = vi.fn();
    renderComposer(onPost);

    fireEvent.click(screen.getByTitle('Add poll'));
    fireEvent.change(screen.getByLabelText('Poll option 1'), {
      target: { value: 'Coffee' },
    });
    fireEvent.change(screen.getByLabelText('Poll option 2'), {
      target: { value: 'Tea' },
    });
    fireEvent.click(screen.getByTestId('poll-level-picker'));
    fireEvent.click(await screen.findByRole('menuitem', { name: 'Level 3+' }));
    fireEvent.click(screen.getByRole('radio', { name: 'Minter weight' }));
    fireEvent.click(screen.getByRole('button', { name: 'Post' }));

    const content = onPost.mock.calls[0][0] as {
      poll: { voterRules?: unknown; weighting?: unknown };
    };
    expect(content.poll.voterRules).toEqual({ minLevel: 3 });
    expect(content.poll.weighting).toBe('minting');
  });

  describe('the text field for the question', () => {
    // jsdom has no scrollIntoView; note which element asked to be shown.
    const scrolled: Array<{ element: Element; options: unknown }> = [];
    const width = Object.getOwnPropertyDescriptor(window, 'innerWidth');

    beforeEach(() => {
      scrolled.length = 0;
      holdElementAboveKeyboard.mockClear();
      Object.defineProperty(HTMLElement.prototype, 'scrollIntoView', {
        configurable: true,
        value(this: Element, options?: unknown) {
          scrolled.push({ element: this, options });
        },
      });
    });

    afterEach(() => {
      delete (HTMLElement.prototype as { scrollIntoView?: unknown })
        .scrollIntoView;
      if (width) Object.defineProperty(window, 'innerWidth', width);
    });

    it('is shown and focused, with the caret at the end, after Add poll', () => {
      renderComposer();
      const field = screen.getByTestId('new-post-composer');
      field.textContent = 'Coffee or tea?';
      fireEvent.input(field);

      // The tap on the button takes focus from the field.
      const addPoll = screen.getByRole('button', { name: 'Add poll' });
      act(() => addPoll.focus());
      fireEvent.click(addPoll);

      expect(screen.getByLabelText('Poll option 1')).toBeInTheDocument();
      expect(document.activeElement).toBe(field);
      expect(scrolled).toContainEqual({
        element: field,
        options: { block: 'nearest' },
      });
      const caret = window.getSelection()!.getRangeAt(0);
      expect(caret.collapsed).toBe(true);
      const rest = document.createRange();
      rest.setStart(caret.endContainer, caret.endOffset);
      rest.setEnd(field, field.childNodes.length);
      expect(rest.toString()).toBe('');
    });

    it('is held above a phone keyboard in place of the taller composer', () => {
      Object.defineProperty(window, 'innerWidth', {
        configurable: true,
        value: 390,
      });
      renderComposer();
      const field = screen.getByTestId('new-post-composer');
      act(() => field.focus());
      expect(holdElementAboveKeyboard).toHaveBeenCalledTimes(1);
      expect(holdElementAboveKeyboard.mock.calls[0][0]).not.toBe(field);
      const releaseComposer = holdElementAboveKeyboard.mock.results[0].value;

      fireEvent.click(screen.getByTitle('Add poll'));

      expect(document.activeElement).toBe(field);
      expect(releaseComposer).toHaveBeenCalled();
      expect(holdElementAboveKeyboard.mock.lastCall?.[0]).toBe(field);
    });
  });

  describe('with an end time', () => {
    const NOW = new Date(2026, 9, 1, 12, 3).getTime();

    afterEach(() => {
      vi.useRealTimers();
    });

    async function pollEndingInAnHour(onPost: (content: unknown) => void) {
      vi.useFakeTimers({ toFake: ['Date'] });
      vi.setSystemTime(NOW);
      renderComposer(onPost);
      fireEvent.click(screen.getByTitle('Add poll'));
      fireEvent.change(screen.getByLabelText('Poll option 1'), {
        target: { value: 'Coffee' },
      });
      fireEvent.change(screen.getByLabelText('Poll option 2'), {
        target: { value: 'Tea' },
      });
      fireEvent.click(screen.getByTestId('poll-length'));
      fireEvent.click(await screen.findByRole('button', { name: '1 hour' }));
      fireEvent.click(screen.getByRole('button', { name: 'Set' }));
      await waitFor(() =>
        expect(screen.queryByTestId('poll-end-picker')).not.toBeInTheDocument()
      );
    }

    it('publishes when voting closes', async () => {
      const onPost = vi.fn();
      await pollEndingInAnHour(onPost);

      fireEvent.click(screen.getByRole('button', { name: 'Post' }));

      expect(onPost).toHaveBeenCalledWith(
        expect.objectContaining({
          poll: {
            options: [
              { id: 'opt_1', text: 'Coffee' },
              { id: 'opt_2', text: 'Tea' },
            ],
            endsAt: new Date(2026, 9, 1, 13, 5).getTime(),
          },
        })
      );
    });

    it('asks for a later time when the end passed while writing', async () => {
      const onPost = vi.fn();
      await pollEndingInAnHour(onPost);
      vi.setSystemTime(NOW + 2 * 60 * 60_000);

      fireEvent.click(screen.getByRole('button', { name: 'Post' }));

      expect(onPost).not.toHaveBeenCalled();
      expect(showError).toHaveBeenCalledWith(
        'The poll end time has passed. Pick a later time.'
      );
    });
  });
});
