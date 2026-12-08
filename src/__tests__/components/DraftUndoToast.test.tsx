import { afterEach, describe, expect, it, vi } from 'vitest';
import { act, fireEvent, render, screen } from '@testing-library/react';
import { ThemeProvider, createTheme } from '@mui/material/styles';
import { DRAFT_UNDO_MS, DraftUndoToast } from '../../components/DraftUndoToast';
import {
  offerDraftUndo,
  readComposerDraft,
  readDiscardedDraft,
  replyDraftKey,
  resetComposerDrafts,
  saveComposerDraft,
  type ComposerDraft,
} from '../../utils/composerDrafts';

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

function renderToast() {
  render(
    <ThemeProvider theme={createTheme()}>
      <DraftUndoToast />
    </ThemeProvider>
  );
}

describe('DraftUndoToast', () => {
  afterEach(() => {
    vi.useRealTimers();
    resetComposerDrafts();
  });

  it('says the draft was discarded, and Undo brings it and its composer back', () => {
    renderToast();
    const key = replyDraftKey('POST_1');
    const reopen = vi.fn();

    expect(screen.queryByText('Draft discarded')).toBeNull();
    act(() => offerDraftUndo({ key, draft: draftOf('Half a reply'), reopen }));
    expect(screen.getByText('Draft discarded')).toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: 'Undo' }));

    expect(readComposerDraft(key)?.text).toBe('Half a reply');
    expect(reopen).toHaveBeenCalledTimes(1);
    expect(readDiscardedDraft()).toBeNull();
  });

  it('lets the draft go after a few seconds', () => {
    vi.useFakeTimers();
    renderToast();
    const key = replyDraftKey('POST_1');

    act(() => offerDraftUndo({ key, draft: draftOf('Half a reply') }));
    act(() => {
      vi.advanceTimersByTime(DRAFT_UNDO_MS - 100);
    });
    expect(readDiscardedDraft()).not.toBeNull();
    act(() => {
      vi.advanceTimersByTime(200);
    });

    expect(readDiscardedDraft()).toBeNull();
    expect(readComposerDraft(key)).toBeNull();
  });

  it('keeps a draft written since for the same post', () => {
    renderToast();
    const key = replyDraftKey('POST_1');
    const reopen = vi.fn();
    act(() => offerDraftUndo({ key, draft: draftOf('Old words'), reopen }));
    saveComposerDraft(key, draftOf('New words'));

    fireEvent.click(screen.getByRole('button', { name: 'Undo' }));

    expect(readComposerDraft(key)?.text).toBe('New words');
    expect(reopen).toHaveBeenCalled();
  });
});
