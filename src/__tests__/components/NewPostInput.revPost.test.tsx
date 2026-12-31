import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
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

vi.mock('../../utils/revQdn', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../../utils/revQdn')>()),
  fetchRevDocument: vi.fn(async () => null),
}));

import { NewPostInput } from '../../components/NewPostInput';
import { resetRevArchives } from '../../hooks/useUserRevArchive';
import { createTestStore, jotaiWrapper } from '../../test/jotaiTestHelpers';
import {
  NEW_POST_DRAFT_KEY,
  readComposerDraft,
  resetComposerDrafts,
  saveComposerDraft,
} from '../../utils/composerDrafts';
import type { RevPostItem } from '../../utils/revPost';

const NOW = Date.now();
const photo: RevPostItem = {
  name: 'viewer',
  identifier: 'rev_1',
  createdAt: NOW - 60_000,
  type: 'image',
  batchId: 'set1',
  batchIndex: 0,
};
const video: RevPostItem = {
  name: 'viewer',
  identifier: 'rev_2',
  createdAt: NOW - 30_000,
  type: 'video',
  durationMs: 8_000,
  batchId: 'set1',
  batchIndex: 1,
};

function renderComposer(revs: RevPostItem[], onPost = vi.fn()) {
  const Wrapper = jotaiWrapper(createTestStore());
  render(
    <Wrapper>
      <ThemeProvider theme={createTheme()}>
        <NewPostInput
          userName="viewer"
          draftKey={NEW_POST_DRAFT_KEY}
          initialRevs={revs}
          onPost={onPost}
        />
      </ThemeProvider>
    </Wrapper>
  );
  return onPost;
}

function mediaButtons() {
  return [
    screen.queryByTitle(/^Add images/),
    screen.queryByRole('button', { name: 'Add GIF' }),
    screen.queryByTitle('Add video'),
    screen.queryByRole('button', { name: 'Add attachment' }),
    screen.queryByRole('button', { name: 'Add poll' }),
  ].filter(Boolean);
}

describe('NewPostInput with your Revs', () => {
  beforeEach(() => resetRevArchives());
  afterEach(() => resetComposerDrafts());

  it('is a Rev post: the gold Revs, your words, and nothing else to add', () => {
    saveComposerDraft(NEW_POST_DRAFT_KEY, {
      text: 'Half a post',
      html: 'Half a post',
      afterText: '',
      afterHtml: '',
      detachedEmbeds: [],
      media: [],
      plainLinks: [],
      quotedPost: null,
      quotedPreview: null,
      pollOptions: null,
      pollAnonymous: false,
      pollVoteKey: null,
      pollEndsAt: null,
      pollRules: null,
      pollWeighs: 'votes',
      visibility: 'public',
      showFormatToolbar: false,
    });
    renderComposer([photo, video]);

    expect(screen.getByTestId('rev-post-block')).toBeInTheDocument();
    expect(screen.getByTestId('rev-post-ribbon')).toHaveTextContent(
      /2 Revs shared on/
    );
    expect(screen.getAllByTestId('rev-post-tile')).toHaveLength(2);
    expect(screen.getByTestId('new-post-composer')).toHaveAttribute(
      'data-placeholder',
      'Say something about your Revs…'
    );
    expect(mediaButtons()).toHaveLength(0);
    // The Revs alone are enough to post, and a waiting draft is left alone.
    expect(screen.getByRole('button', { name: 'Post' })).toBeEnabled();
    expect(readComposerDraft(NEW_POST_DRAFT_KEY)?.text).toBe('Half a post');
  });

  it('posts the Revs with whatever is written', async () => {
    const onPost = renderComposer([photo, video]);
    const editor = screen.getByTestId('new-post-composer');
    editor.textContent = 'A day out';
    fireEvent.input(editor);
    fireEvent.click(screen.getByRole('button', { name: 'Post' }));

    await waitFor(() => expect(onPost).toHaveBeenCalled());
    const content = onPost.mock.calls[0][0];
    expect(content.text).toContain('A day out');
    expect(content.revs).toEqual([photo, video]);
    expect(content.media).toEqual([]);
    expect(content.groupId).toBeUndefined();
  });

  it('leaves out a Rev that is unticked, but always keeps one', async () => {
    const onPost = renderComposer([photo, video]);
    fireEvent.click(screen.getByRole('button', { name: 'Leave out Rev 1' }));
    expect(screen.getByTestId('rev-post-ribbon')).toHaveTextContent(
      /^Rev ?Rev shared on/
    );
    // The last one stays.
    fireEvent.click(screen.getByRole('button', { name: 'Leave out Rev 2' }));
    expect(
      screen.getByRole('button', { name: 'Leave out Rev 2' })
    ).toHaveAttribute('aria-pressed', 'true');

    fireEvent.click(screen.getByRole('button', { name: 'Post' }));
    await waitFor(() => expect(onPost).toHaveBeenCalled());
    expect(onPost.mock.calls[0][0].revs).toEqual([video]);
  });

  it('becomes a plain post again when the Revs are taken off', () => {
    renderComposer([photo]);
    expect(screen.getByTestId('new-post-composer')).toHaveAttribute(
      'data-placeholder',
      'Say something about your Rev…'
    );
    fireEvent.click(
      screen.getByRole('button', { name: 'Take the Revs off this post' })
    );
    expect(screen.queryByTestId('rev-post-block')).toBeNull();
    expect(mediaButtons().length).toBeGreaterThan(0);
    expect(screen.getByRole('button', { name: 'Post' })).toBeDisabled();
  });
});
