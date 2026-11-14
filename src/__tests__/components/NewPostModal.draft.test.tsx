import { afterEach, describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen } from '@testing-library/react';
import { ThemeProvider, createTheme } from '@mui/material/styles';

const draftKeys: Array<string | undefined> = [];

vi.mock('../../components/NewPostInput', async () => {
  const { useLayoutEffect } =
    await vi.importActual<typeof import('react')>('react');
  const { openComposerDraft } = await vi.importActual<
    typeof import('../../utils/composerDrafts')
  >('../../utils/composerDrafts');
  return {
    NewPostInput: ({ draftKey }: { draftKey?: string }) => {
      draftKeys.push(draftKey);
      // Open on its draft, as the real composer is.
      useLayoutEffect(
        () => (draftKey ? openComposerDraft(draftKey, () => {}) : undefined),
        [draftKey]
      );
      return null;
    },
  };
});

vi.mock('../../components/QortalAvatar', () => ({
  QortalAvatar: () => null,
}));

vi.mock('../../components/ReplyTargetPreview', () => ({
  ReplyTargetPreview: () => null,
}));

import { NewPostModal } from '../../components/NewPostModal';
import {
  NEW_POST_DRAFT_KEY,
  readComposerDraft,
  resetComposerDrafts,
  saveComposerDraft,
  type ComposerDraft,
} from '../../utils/composerDrafts';

function keyFor(props: Partial<Parameters<typeof NewPostModal>[0]>) {
  draftKeys.length = 0;
  render(
    <ThemeProvider theme={createTheme()}>
      <NewPostModal open onClose={() => {}} onPost={() => {}} {...props} />
    </ThemeProvider>
  );
  return draftKeys.at(-1);
}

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

function renderNewPost(onClose = vi.fn()) {
  saveComposerDraft(NEW_POST_DRAFT_KEY, draftOf('Half a post'));
  render(
    <ThemeProvider theme={createTheme()}>
      <NewPostModal open onClose={onClose} onPost={() => {}} />
    </ThemeProvider>
  );
  return onClose;
}

describe('NewPostModal drafts', () => {
  afterEach(() => {
    resetComposerDrafts();
  });

  it('keeps a new post and each reply in a draft of its own, but not an edit', () => {
    expect(keyFor({})).toBe('post');
    expect(
      keyFor({
        isReplying: true,
        replyToUsername: 'bob',
        replyToIdentifier: 'POST_7',
      })
    ).toBe('reply:POST_7');
    expect(keyFor({ isEditing: true })).toBeUndefined();
  });

  it('throws the draft away when closed with the ✕', () => {
    const onClose = renderNewPost();

    fireEvent.click(screen.getByRole('button', { name: 'close' }));

    expect(onClose).toHaveBeenCalled();
    expect(readComposerDraft(NEW_POST_DRAFT_KEY)).toBeNull();
  });

  it('keeps the draft when closed with Escape', () => {
    const onClose = renderNewPost();

    fireEvent.keyDown(screen.getByRole('dialog'), { key: 'Escape' });

    expect(onClose).toHaveBeenCalled();
    expect(readComposerDraft(NEW_POST_DRAFT_KEY)?.text).toBe('Half a post');
  });
});
