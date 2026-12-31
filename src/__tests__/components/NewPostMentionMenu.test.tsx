import { describe, it, expect, vi, beforeEach, onTestFinished } from 'vitest';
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

// Tags people use, as the trends would find them.
const hashtagTrends = vi.hoisted(() => ({
  trends: [
    { topic: '#bitcoin', posts: 9 },
    { topic: '#bitcoinmining', posts: 4 },
    { topic: '#torq', posts: 3 },
  ],
}));

vi.mock('../../hooks/useHashtagTrends', () => ({
  useHashtagTrends: () => ({
    trends: hashtagTrends.trends,
    isLoading: false,
    error: null,
  }),
}));

import { NewPostInput } from '../../components/NewPostInput';
import { followedUsersAtom } from '../../state/global/follows';
import { createTestStore, jotaiWrapper } from '../../test/jotaiTestHelpers';

const qortalRequestMock = vi.fn();

/** Writes `text` in the post box with the caret at `caret`, as typing would. */
function typeWithCaret(text: string, caret: number) {
  const editor = screen.getByTestId('new-post-composer');
  editor.textContent = text;
  const range = document.createRange();
  range.setStart(editor.firstChild as Text, caret);
  range.collapse(true);
  const selection = window.getSelection()!;
  selection.removeAllRanges();
  selection.addRange(range);
  fireEvent.input(editor);
  return editor;
}

function renderComposer() {
  // jsdom has no layout, and the lists are placed by the caret's box.
  Range.prototype.getBoundingClientRect = () =>
    ({ top: 0, bottom: 0, left: 0, right: 0, width: 0, height: 0 }) as DOMRect;
  onTestFinished(() => {
    delete (Range.prototype as Partial<Range>).getBoundingClientRect;
  });
  const Wrapper = jotaiWrapper(createTestStore());
  render(
    <Wrapper>
      <ThemeProvider theme={createTheme()}>
        <NewPostInput userName="alice" />
      </ThemeProvider>
    </Wrapper>
  );
}

const hashtagList = () =>
  screen.queryByRole('listbox', { name: 'Hashtag suggestions' });

function typeMention(text: string) {
  const editor = screen.getByTestId('new-post-composer');
  editor.textContent = text;
  fireEvent.input(editor);
}

describe('NewPostInput mention menu', () => {
  beforeEach(() => {
    qortalRequestMock.mockReset();
    qortalRequestMock.mockImplementation(async (request) =>
      request?.action === 'SEARCH_QDN_RESOURCES'
        ? []
        : [{ name: 'Qortal' }, { name: 'Qortal Justin' }, { name: 'QortalHub' }]
    );
    (globalThis as any).qortalRequest = qortalRequestMock;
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

  it('looks up a word an @ was put in front of, and puts the pick in its place', async () => {
    qortalRequestMock.mockImplementation(async (request) =>
      request?.action === 'SEARCH_NAMES' ? [{ name: 'Q-Blog' }] : []
    );
    renderComposer();

    // "Is anyone still using Q-Blog ?", then "@" typed in front of Q-Blog.
    const editor = typeWithCaret(
      'Is anyone still using @Q-Blog ?',
      'Is anyone still using @'.length
    );
    const option = await screen.findByRole('option', { name: /Q-Blog/ });
    expect(qortalRequestMock).toHaveBeenCalledWith(
      expect.objectContaining({ action: 'SEARCH_NAMES', query: 'Q-Blog' })
    );

    fireEvent.mouseDown(option);
    expect(editor.querySelector('.mention')?.textContent).toBe('@Q-Blog');
    expect(editor.textContent).toBe('Is anyone still using @Q-Blog ?');
  });

  it('offers tags for a word a # was put in front of, and puts the pick in its place', async () => {
    renderComposer();

    const editor = typeWithCaret('I like #bitcoin today', 'I like #'.length);
    const list = await screen.findByRole('listbox', {
      name: 'Hashtag suggestions',
    });
    expect(
      Array.from(list.querySelectorAll('[role="option"]')).map((option) =>
        option.textContent?.split('mention')[0].replace(/\d+ $/, '')
      )
    ).toEqual(['#bitcoin', '#bitcoinmining']);

    fireEvent.mouseDown(screen.getByRole('option', { name: /#bitcoinmining/ }));
    expect(editor.textContent).toBe('I like #bitcoinmining today');
    // Highlighted at once, as a tag typed there would be.
    expect(editor.querySelector('.hashtag')?.textContent).toBe(
      '#bitcoinmining'
    );
    expect(hashtagList()).toBeNull();
  });

  it('takes a tag with the arrow keys and Enter, and leaves Enter as a new line on the tag as written', async () => {
    renderComposer();

    let editor = typeWithCaret('gm #bitcoin', 'gm #bitcoin'.length);
    await screen.findByRole('listbox', { name: 'Hashtag suggestions' });
    fireEvent.keyDown(editor, { key: 'Enter' });
    expect(hashtagList()).toBeNull();
    expect(editor.textContent).not.toContain('bitcoinmining');

    editor = typeWithCaret('gm #bitc', 'gm #bitc'.length);
    await screen.findByRole('listbox', { name: 'Hashtag suggestions' });
    fireEvent.keyDown(editor, { key: 'ArrowDown' });
    fireEvent.keyDown(editor, { key: 'Enter' });
    expect(editor.textContent).toBe('gm #bitcoinmining ');
    expect(editor.querySelector('.hashtag')?.textContent).toBe(
      '#bitcoinmining'
    );
    expect(hashtagList()).toBeNull();
  });

  it('shows no # list for a bare # or a tag nobody uses yet', async () => {
    renderComposer();

    typeWithCaret('gm #', 'gm #'.length);
    typeWithCaret('gm #zzz', 'gm #zzz'.length);
    await new Promise((resolve) => setTimeout(resolve, 50));
    expect(hashtagList()).toBeNull();
  });

  it('lets the writer choose what a name stands for: person, Q-App, website or widget', async () => {
    qortalRequestMock.mockImplementation(async (request) => {
      if (request?.action === 'SEARCH_NAMES') return [{ name: 'Simon James' }];
      if (request?.action !== 'SEARCH_QDN_RESOURCES') return [];
      return request.service === 'APP'
        ? [
            { name: 'Simon James', metadata: { title: 'Simon’s App' } },
            {
              name: 'Simon James',
              identifier: 'go-widget-news',
              metadata: { title: 'News', tags: ['go-widget'] },
            },
          ]
        : [{ name: 'Simon James', metadata: { title: 'Simon’s Site' } }];
    });
    const Wrapper = jotaiWrapper(createTestStore());

    render(
      <Wrapper>
        <ThemeProvider theme={createTheme()}>
          <NewPostInput userName="alice" />
        </ThemeProvider>
      </Wrapper>
    );

    window.getSelection()?.removeAllRanges();
    typeMention('try @Simon J');
    const choices = await screen.findByRole(
      'group',
      { name: 'Mention Simon James as' },
      { timeout: 2000 }
    );
    // New rows put the marked choice back on the person, just after they
    // show: let that happen before the arrow keys.
    await act(async () => {});
    // One row for the name, not a person row plus app rows.
    expect(screen.getAllByRole('option')).toHaveLength(1);
    expect(
      Array.from(choices.querySelectorAll('[data-mention-choice]')).map(
        (choice) => choice.textContent
      )
    ).toEqual(['Person', 'Q-App', 'Website', 'Widget']);

    const editor = screen.getByTestId('new-post-composer');
    const typed = editor.firstChild as Text;
    const range = document.createRange();
    range.setStart(typed, typed.textContent?.length || 0);
    range.collapse(true);
    const selection = window.getSelection()!;
    selection.removeAllRanges();
    selection.addRange(range);

    // Right arrow twice moves to Website; Enter writes its link.
    fireEvent.keyDown(editor, { key: 'ArrowRight' });
    fireEvent.keyDown(editor, { key: 'ArrowRight' });
    expect(
      screen.getByRole('button', { name: /Simon James, Website/ })
    ).toHaveAttribute('aria-pressed', 'true');
    fireEvent.keyDown(editor, { key: 'Enter' });

    expect(editor.querySelector('.app-mention')?.textContent).toBe(
      'qortal://WEBSITE/Simon%20James'
    );
    await new Promise((resolve) => setTimeout(resolve, 50));
    // Kept as a link in the sentence, not lifted out into a card.
    expect(editor.textContent).toContain('try qortal://WEBSITE/Simon%20James');
  });

  it('writes a widget picked on a name row as Hub’s widget link', async () => {
    qortalRequestMock.mockImplementation(async (request) => {
      if (request?.action === 'SEARCH_NAMES') return [{ name: 'Simon James' }];
      if (request?.action !== 'SEARCH_QDN_RESOURCES') return [];
      return request.service === 'APP'
        ? [
            {
              name: 'Simon James',
              identifier: 'go-widget-news',
              metadata: { title: 'News', tags: ['go-widget'] },
            },
          ]
        : [];
    });
    const Wrapper = jotaiWrapper(createTestStore());
    render(
      <Wrapper>
        <ThemeProvider theme={createTheme()}>
          <NewPostInput userName="alice" />
        </ThemeProvider>
      </Wrapper>
    );

    window.getSelection()?.removeAllRanges();
    typeMention('@Simon J');
    const widget = await screen.findByRole(
      'button',
      { name: 'Simon James, Widget: News' },
      { timeout: 2000 }
    );
    const editor = screen.getByTestId('new-post-composer');
    const typed = editor.firstChild as Text;
    const range = document.createRange();
    range.setStart(typed, typed.textContent?.length || 0);
    range.collapse(true);
    window.getSelection()!.removeAllRanges();
    window.getSelection()!.addRange(range);
    fireEvent.mouseDown(widget);

    expect(editor.querySelector('.app-mention')?.textContent).toBe(
      'qortal://APP/Simon%20James?identifier=go-widget-news'
    );
  });

  it('offers @ names in the text under a card too, and writes the pick there', async () => {
    qortalRequestMock.mockImplementation(async (request) => {
      if (request?.action === 'SEARCH_NAMES') return [{ name: 'Simon James' }];
      return [];
    });
    const Wrapper = jotaiWrapper(createTestStore());
    render(
      <Wrapper>
        <ThemeProvider theme={createTheme()}>
          <NewPostInput userName="alice" />
        </ThemeProvider>
      </Wrapper>
    );

    window.getSelection()?.removeAllRanges();
    const editor = screen.getByTestId('new-post-composer');
    editor.textContent =
      'Above the card\n\nqortal://APP/Q-Tube/channel/Publisher/videos\n\nUnder';
    fireEvent.input(editor);
    const below = await screen.findByTestId('composer-text-after-embed');

    window.getSelection()?.removeAllRanges();
    below.textContent = 'thanks @Sim';
    fireEvent.input(below);

    expect(
      await screen.findByRole('option', { name: /Simon James/ })
    ).toBeInTheDocument();
    const typed = below.firstChild as Text;
    const range = document.createRange();
    range.setStart(typed, typed.textContent?.length || 0);
    range.collapse(true);
    const selection = window.getSelection()!;
    selection.removeAllRanges();
    selection.addRange(range);
    fireEvent.keyDown(below, { key: 'Enter' });

    expect(below.querySelector('.mention')?.textContent).toBe('@{Simon James}');
    expect(editor.querySelector('.mention')).toBeNull();
    expect(
      screen.queryByRole('listbox', { name: 'Mention suggestions' })
    ).not.toBeInTheDocument();
  });

  it('writes the picked name when a link and an unfinished name are pasted together', async () => {
    qortalRequestMock.mockImplementation(async (request) => {
      if (request?.action === 'SEARCH_NAMES') return [{ name: 'Q-Tube' }];
      return [];
    });
    // jsdom has no layout, and the list is placed by the caret's box.
    Range.prototype.getBoundingClientRect = () =>
      ({
        top: 0,
        bottom: 0,
        left: 0,
        right: 0,
        width: 0,
        height: 0,
      }) as DOMRect;
    onTestFinished(() => {
      delete (Range.prototype as Partial<Range>).getBoundingClientRect;
    });
    const Wrapper = jotaiWrapper(createTestStore());
    render(
      <Wrapper>
        <ThemeProvider theme={createTheme()}>
          <NewPostInput userName="alice" />
        </ThemeProvider>
      </Wrapper>
    );

    const editor = screen.getByTestId('new-post-composer');
    editor.textContent =
      'see qortal://APP/Q-Tube/channel/Publisher/videos by @Q-Tu';
    const typed = editor.firstChild as Text;
    const range = document.createRange();
    range.setStart(typed, typed.textContent?.length || 0);
    range.collapse(true);
    const selection = window.getSelection()!;
    selection.removeAllRanges();
    selection.addRange(range);
    fireEvent.input(editor);

    fireEvent.mouseDown(await screen.findByRole('option', { name: /Q-Tube/ }));

    // The link becomes its card once the name is picked, and the text after
    // it moves under the card with the picked name, not the typed one.
    const below = await screen.findByTestId('composer-text-after-embed');
    await waitFor(() =>
      expect(below.querySelector('.mention')?.getAttribute('data-name')).toBe(
        'Q-Tube'
      )
    );
    expect(document.querySelector('.mention[data-name="Q-Tu"]')).toBeNull();
    expect(editor.textContent?.trim()).toBe('see');
  });
});
