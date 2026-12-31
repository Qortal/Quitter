import { afterEach, describe, it, expect, vi } from 'vitest';
import { useState } from 'react';
import {
  act,
  fireEvent,
  render,
  screen,
  waitFor,
} from '@testing-library/react';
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
import {
  discardComposerDraft,
  isComposerDraftWaiting,
  readComposerDraft,
  replyDraftKey,
  resetComposerDrafts,
} from '../../utils/composerDrafts';

const KEY = replyDraftKey('POST_1');

function renderComposer(
  props: Partial<Parameters<typeof NewPostInput>[0]> = {}
) {
  const Wrapper = jotaiWrapper(createTestStore());
  return render(
    <Wrapper>
      <ThemeProvider theme={createTheme()}>
        <NewPostInput userName="alice" isReplying draftKey={KEY} {...props} />
      </ThemeProvider>
    </Wrapper>
  );
}

function type(text: string, editor = screen.getByTestId('new-post-composer')) {
  editor.textContent = text;
  fireEvent.input(editor);
}

/** A reply window that closes once its reply is published, as Torq's does. */
function ClosesWhenSent() {
  const [open, setOpen] = useState(true);
  return open ? (
    <NewPostInput
      userName="alice"
      isReplying
      draftKey={KEY}
      onPost={async () => {
        // Published: the window closes before the composer hears back.
        await Promise.resolve();
        setOpen(false);
      }}
    />
  ) : null;
}

describe('NewPostInput drafts', () => {
  afterEach(() => {
    resetComposerDrafts();
    vi.restoreAllMocks();
  });

  it('gives a reply closed by mistake back when it opens again', () => {
    const first = renderComposer();
    type('Half a thought');
    first.unmount();

    expect(readComposerDraft(KEY)?.text).toBe('Half a thought');

    renderComposer();
    expect(screen.getByTestId('new-post-composer')).toHaveTextContent(
      'Half a thought'
    );
    expect(screen.getByRole('button', { name: 'Post' })).toBeEnabled();
  });

  it('keeps formatting the author added', () => {
    const first = renderComposer();
    const editor = screen.getByTestId('new-post-composer');
    editor.innerHTML = '<b>Loud</b> and quiet';
    fireEvent.input(editor);
    first.unmount();

    renderComposer();
    expect(
      screen.getByTestId('new-post-composer').querySelector('b')
    ).toHaveTextContent('Loud');
  });

  it('forgets the draft once the reply goes out', async () => {
    const onPost = vi.fn(async () => {});
    const first = renderComposer({ onPost });
    type('Sent for real');
    fireEvent.click(screen.getByRole('button', { name: 'Post' }));
    await waitFor(() => expect(onPost).toHaveBeenCalled());
    await waitFor(() => expect(readComposerDraft(KEY)).toBeNull());
    first.unmount();

    expect(readComposerDraft(KEY)).toBeNull();
  });

  it('keeps nothing of a reply whose window closes as it goes out', async () => {
    const Wrapper = jotaiWrapper(createTestStore());
    render(
      <Wrapper>
        <ThemeProvider theme={createTheme()}>
          <ClosesWhenSent />
        </ThemeProvider>
      </Wrapper>
    );
    type('Sent from the reply window');
    fireEvent.click(screen.getByRole('button', { name: 'Post' }));
    await waitFor(() =>
      expect(screen.queryByTestId('new-post-composer')).toBeNull()
    );

    expect(readComposerDraft(KEY)).toBeNull();
    // The post page's reply box opened afterwards starts empty.
    renderComposer();
    expect(screen.getByTestId('new-post-composer')).toHaveTextContent('');
  });

  it('empties every composer on the draft once one sends it', async () => {
    const first = renderComposer();
    type('One reply, two boxes');
    first.unmount();

    // The post page's reply box and the reply window both pick it up.
    const onPost = vi.fn(async () => {});
    renderComposer();
    renderComposer({ onPost });
    const [pageBox, windowBox] = screen.getAllByTestId('new-post-composer');
    expect(pageBox).toHaveTextContent('One reply, two boxes');
    fireEvent.click(screen.getAllByRole('button', { name: 'Post' })[1]);
    await waitFor(() => expect(onPost).toHaveBeenCalled());

    await waitFor(() => expect(pageBox).toHaveTextContent(''));
    expect(windowBox).toHaveTextContent('');
    expect(readComposerDraft(KEY)).toBeNull();
  });

  it('throws the draft away from the ✕ but keeps it when closed otherwise', () => {
    const first = renderComposer();
    type('Keep me');
    first.unmount();
    expect(readComposerDraft(KEY)?.text).toBe('Keep me');

    const second = renderComposer();
    act(() => discardComposerDraft(KEY));
    expect(screen.getByTestId('new-post-composer')).toHaveTextContent('');
    second.unmount();

    expect(readComposerDraft(KEY)).toBeNull();
  });

  it('leaves a draft alone when no composer on it is open', () => {
    const first = renderComposer();
    type('Not open now');
    first.unmount();

    // A composer opened with a shared photo has no draft of its own.
    discardComposerDraft(KEY);
    expect(readComposerDraft(KEY)?.text).toBe('Not open now');
  });

  it('points out a kept draft only while its composer is closed', () => {
    const first = renderComposer();
    type('Waiting');
    expect(isComposerDraftWaiting(KEY)).toBe(false);
    first.unmount();
    expect(isComposerDraftWaiting(KEY)).toBe(true);

    const second = renderComposer();
    expect(isComposerDraftWaiting(KEY)).toBe(false);
    second.unmount();
    expect(isComposerDraftWaiting(KEY)).toBe(true);
  });

  it('forgets a draft the author emptied', () => {
    const first = renderComposer();
    type('Never mind');
    type('');
    first.unmount();

    expect(readComposerDraft(KEY)).toBeNull();
  });

  it('leaves a draft alone in an empty composer it never wrote in', () => {
    const writer = renderComposer();
    type('From the reply window');
    // The post page's reply box was already open, empty, for the same post.
    const idle = renderComposer();
    writer.unmount();
    idle.unmount();

    expect(readComposerDraft(KEY)?.text).toBe('From the reply window');
  });

  it('starts an edit from the post, not from a draft', () => {
    const first = renderComposer();
    type('Draft text');
    first.unmount();

    renderComposer({ isEditing: true, initialText: 'Published text' });
    expect(screen.getByTestId('new-post-composer')).toHaveTextContent(
      'Published text'
    );
    expect(readComposerDraft(KEY)?.text).toBe('Draft text');
  });
});
