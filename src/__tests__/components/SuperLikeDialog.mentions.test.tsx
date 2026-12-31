import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen } from '@testing-library/react';
import { ThemeProvider, createTheme } from '@mui/material/styles';
import { showError } from 'qapp-core';
import { SuperLikeDialog } from '../../components/superlikes/SuperLikeDialog';
import type { AppMentionSuggestion } from '../../utils/appMentions';

const found = vi.hoisted(() => ({
  names: [] as string[],
  apps: [] as AppMentionSuggestion[],
  searchNames: vi.fn(),
  searchApps: vi.fn(),
}));

vi.mock('qapp-core', () => ({
  useGlobal: () => ({ auth: { name: 'bob', address: '' } }),
  showError: vi.fn(),
  showSuccess: vi.fn(),
}));

vi.mock('../../hooks/useSuperLikes', () => ({
  useSendSuperLike: () => ({ send: vi.fn(), unfinishedByPost: {} }),
  usableUnfinished: () => undefined,
}));

// The balance isn't what these are about, and answers after they end.
vi.mock('../../utils/superLikes', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../../utils/superLikes')>()),
  loadQortBalance: () => new Promise(() => {}),
}));

vi.mock('../../hooks/useMentionSearch', () => ({
  useMentionSearch: () => ({
    suggestions: found.names,
    isSearching: false,
    search: found.searchNames,
    reset: () => {},
  }),
}));

vi.mock('../../hooks/useAppMentionSearch', () => ({
  useAppMentionSearch: () => ({
    apps: found.apps,
    search: found.searchApps,
    reset: () => {},
  }),
}));

vi.mock('../../components/QortalAvatar', () => ({ QortalAvatar: () => null }));

vi.mock('../../components/EmojiPickerLoader', () => ({
  EmojiPickerLoader: () => null,
  preloadEmojiPicker: () => {},
}));

const target = { postId: 'POST_0', author: 'dave', snippet: 'Hello' };

function renderDialog(onClose = vi.fn(), behind = vi.fn()) {
  render(
    <ThemeProvider theme={createTheme()}>
      {/* The post the dialog was opened from. */}
      <div onMouseDown={behind} onClick={behind}>
        <SuperLikeDialog open target={target} onClose={onClose} />
      </div>
    </ThemeProvider>
  );
  return screen.getByLabelText('Message (optional)') as HTMLTextAreaElement;
}

/** Types the text with the caret at its end, as a person would. */
function type(field: HTMLTextAreaElement, text: string) {
  fireEvent.change(field, { target: { value: text } });
}

const list = () =>
  screen.queryByRole('listbox', { name: 'Mention suggestions' });

beforeEach(() => {
  found.names = ['Qortal Justin'];
  found.apps = [];
  (globalThis as { qortalRequest?: unknown }).qortalRequest = vi.fn(
    async () => []
  );
});

afterEach(() => {
  found.searchNames.mockReset();
  found.searchApps.mockReset();
  vi.mocked(showError).mockReset();
});

describe('SuperLike message mentions', () => {
  it('lists people for an @ and puts a picked name in, caret after it', () => {
    const behind = vi.fn();
    const field = renderDialog(vi.fn(), behind);

    type(field, 'Thanks @Qor');
    expect(found.searchNames).toHaveBeenLastCalledWith('Qor');
    expect(found.searchApps).toHaveBeenLastCalledWith('Qor');
    fireEvent.mouseDown(screen.getByRole('option', { name: /Qortal Justin/ }));

    expect(field.value).toBe('Thanks @{Qortal Justin} ');
    expect(field.selectionStart).toBe(field.value.length);
    expect(list()).toBeNull();
    // The post behind the dialog doesn't open.
    expect(behind).not.toHaveBeenCalled();
    // The preview reads it as a post shows it.
    expect(screen.getByText('Thanks @Qortal Justin')).toBeInTheDocument();
  });

  it('treats a picked name as finished while typing goes on', () => {
    found.names = ['alice'];
    const field = renderDialog();
    field.focus();

    type(field, 'Hi @ali');
    fireEvent.mouseDown(screen.getByRole('option', { name: /alice/ }));
    expect(field.value).toBe('Hi @alice ');
    // The caret moved: a selection event follows.
    fireEvent.keyUp(field, { key: 'Enter' });
    expect(list()).toBeNull();

    type(field, 'Hi @alice and thanks');
    expect(list()).toBeNull();

    // Changing the name itself looks it up again.
    type(field, 'Hi @alic');
    expect(list()).not.toBeNull();
  });

  it('puts a Q-App in as its link, shown by name in the preview', () => {
    found.names = ['Q-Tube'];
    found.apps = [{ name: 'Q-Tube', service: 'APP', title: 'Q-Tube' }];
    const field = renderDialog();

    type(field, 'For videos, open @Q-T');
    fireEvent.mouseDown(
      screen.getByRole('button', { name: 'Q-Tube, Q-App: Q-Tube' })
    );

    expect(field.value).toBe('For videos, open qortal://APP/Q-Tube ');
    expect(screen.getByText('For videos, open Q-Tube')).toBeInTheDocument();
  });

  it('picks the highlighted person with Enter', () => {
    const field = renderDialog();

    type(field, '@Qor');
    fireEvent.keyDown(field, { key: 'Enter' });

    expect(field.value).toBe('@{Qortal Justin} ');
  });

  it('closes the list on Escape and leaves the dialog open', () => {
    const onClose = vi.fn();
    const field = renderDialog(onClose);

    type(field, '@Qor');
    expect(list()).not.toBeNull();
    fireEvent.keyDown(field, { key: 'Escape' });

    expect(list()).toBeNull();
    expect(onClose).not.toHaveBeenCalled();
    expect(field.value).toBe('@Qor');
  });

  it('keeps the list closed after Escape until the mention changes', () => {
    const field = renderDialog();
    field.focus();

    type(field, '@Qor');
    fireEvent.keyDown(field, { key: 'Escape' });
    // A key let go after Escape still reports where the caret is.
    fireEvent.keyUp(field, { key: 'r' });
    expect(list()).toBeNull();

    type(field, '@Qort');
    expect(list()).not.toBeNull();
  });

  it('closes the list on a click elsewhere in the dialog', () => {
    const field = renderDialog();

    type(field, '@Qor');
    expect(list()).not.toBeNull();
    fireEvent.mouseDown(screen.getByText('SuperLike', { selector: 'h2' }));

    expect(list()).toBeNull();
  });

  it('refuses a pick that would make the message too long', () => {
    const field = renderDialog();
    const long = `${'x'.repeat(271)} @Qor`;

    type(field, long);
    fireEvent.mouseDown(screen.getByRole('option', { name: /Qortal Justin/ }));

    expect(field.value).toBe(long);
    expect(showError).toHaveBeenCalledWith(
      'That won’t fit: a message can be up to 280 characters.'
    );
  });
});
