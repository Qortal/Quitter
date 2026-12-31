import { afterEach, describe, expect, it, vi } from 'vitest';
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

// The card itself is tested on its own; here only that it is there.
vi.mock('../../components/revs/RevShareCard', () => ({
  RevShareCard: ({ link }: { link: { name: string; identifier: string } }) => (
    <div data-testid="rev-share-card">
      {link.name}/{link.identifier}
    </div>
  ),
}));

import { NewPostInput } from '../../components/NewPostInput';
import { createTestStore, jotaiWrapper } from '../../test/jotaiTestHelpers';
import {
  NEW_POST_DRAFT_KEY,
  readComposerDraft,
  resetComposerDrafts,
  saveComposerDraft,
  type ComposerDraft,
} from '../../utils/composerDrafts';

const REV = 'qortal://APP/Torq/rev/ann/rev_1';

function draftOf(text: string): ComposerDraft {
  return {
    text,
    html: text,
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
  };
}

function renderComposer(onPost = vi.fn()) {
  const Wrapper = jotaiWrapper(createTestStore());
  render(
    <Wrapper>
      <ThemeProvider theme={createTheme()}>
        <NewPostInput
          userName="viewer"
          draftKey={NEW_POST_DRAFT_KEY}
          initialCards={[REV]}
          onPost={onPost}
        />
      </ThemeProvider>
    </Wrapper>
  );
  return onPost;
}

describe('NewPostInput with a shared Rev', () => {
  afterEach(() => {
    resetComposerDrafts();
  });

  it('starts a new post with the Rev’s card, leaving a waiting draft alone', () => {
    saveComposerDraft(NEW_POST_DRAFT_KEY, draftOf('Half a post'));
    renderComposer();

    expect(screen.getByTestId('rev-share-card')).toHaveTextContent(
      'ann/rev_1'
    );
    expect(screen.getByTestId('new-post-composer')).toHaveTextContent('');
    expect(readComposerDraft(NEW_POST_DRAFT_KEY)?.text).toBe('Half a post');
    // A card alone is enough to post.
    expect(screen.getByRole('button', { name: 'Post' })).toBeEnabled();
  });

  it('posts the Rev’s link with whatever is written', async () => {
    const onPost = renderComposer();
    const editor = screen.getByTestId('new-post-composer');
    editor.textContent = 'Watch this one';
    fireEvent.input(editor);
    fireEvent.click(screen.getByRole('button', { name: 'Post' }));

    await waitFor(() => expect(onPost).toHaveBeenCalled());
    const text = onPost.mock.calls[0][0].text as string;
    expect(text).toContain('Watch this one');
    expect(text).toContain(REV);
  });
});
