import { beforeEach, describe, expect, it, vi } from 'vitest';
import {
  createEvent,
  fireEvent,
  render,
  screen,
  waitFor,
  within,
} from '@testing-library/react';
import { ThemeProvider, createTheme } from '@mui/material/styles';

vi.mock('qapp-core', () => ({
  showError: vi.fn(),
  showSuccess: vi.fn(),
  useGlobal: () => ({ auth: { name: 'bob', address: 'ADDR' } }),
}));

vi.mock('../../hooks/useMediaInfo', () => ({
  useMediaInfo: () => ({ isHEVC: () => false }),
}));

vi.mock('../../hooks/useVideoMetadata', () => ({
  useVideoMetadata: () => ({ videosWithMetadata: [], isLoading: false }),
}));

import { CardEmbeds, cardEmbedUrls } from '../../components/CardEmbeds';
import { NewPostInput } from '../../components/NewPostInput';
import { EMBED_DISMISS_NOTE } from '../../components/EmbedDismissButton';
import { createTestStore, jotaiWrapper } from '../../test/jotaiTestHelpers';
import {
  hasRichFormatting,
  joinRichCardGaps,
  splitRichCardGaps,
  stripHiddenUrlsFromRichText,
} from '../../utils/postRichText';
import {
  resolveCompatPublishedRichText,
  splitBetweenCardEmbeds,
  textAroundCards,
  visibleRichPostText,
} from '../../utils/quitterCompat';
import { replyDraftKey, resetComposerDrafts } from '../../utils/composerDrafts';

const CHANNEL = 'qortal://APP/Q-Tube/channel/Dane/videos';
const APP = 'qortal://APP/Q-Mail';
const GROUP = 'qortal://use-group/action-join/groupid-5';
const ARTICLE = 'qortal://APP/SubWire/article/alice/article_7';
const SHOP = 'qortal://APP/Q-Mail/inbox';

function renderComposer(onPost = vi.fn().mockResolvedValue(undefined)) {
  const Wrapper = jotaiWrapper(createTestStore());
  render(
    <Wrapper>
      <ThemeProvider theme={createTheme()}>
        <NewPostInput userName="bob" onPost={onPost} />
      </ThemeProvider>
    </Wrapper>
  );
  return onPost;
}

async function writeCards(...urls: string[]) {
  const editor = screen.getByTestId('new-post-composer');
  editor.textContent = urls.join('\n');
  fireEvent.input(editor);
  await waitFor(() =>
    expect(screen.getAllByTestId('composer-card-embed')).toHaveLength(
      urls.length
    )
  );
}

/** Which link each card in the composer shows, from its name, top to bottom. */
function cardOrder() {
  return screen
    .getAllByTestId('composer-card-embed')
    .map((card) =>
      card.querySelector('[data-qtube-channel-embed]') ? CHANNEL : APP
    );
}

async function publishedText(onPost: ReturnType<typeof vi.fn>) {
  fireEvent.click(screen.getByRole('button', { name: 'Post' }));
  await waitFor(() => expect(onPost).toHaveBeenCalled());
  return onPost.mock.calls[0][0].text as string;
}

describe('card embed order', () => {
  beforeEach(() => {
    (globalThis as unknown as { qortalRequest: unknown }).qortalRequest = vi
      .fn()
      .mockResolvedValue({});
  });

  it('follows the text across every kind of card', () => {
    expect(cardEmbedUrls(`${APP}\n${ARTICLE}\n${GROUP}\n${CHANNEL}`)).toEqual([
      APP,
      ARTICLE,
      GROUP,
      CHANNEL,
    ]);
    expect(cardEmbedUrls(`${GROUP}\n${CHANNEL}\n${APP}`)).toEqual([
      GROUP,
      CHANNEL,
      APP,
    ]);
  });

  it('is not fooled by one link starting with another', () => {
    expect(cardEmbedUrls(`${SHOP}\n${CHANNEL}\n${APP}`)).toEqual([
      SHOP,
      CHANNEL,
      APP,
    ]);
  });

  it('leaves out a link kept as plain text', () => {
    expect(cardEmbedUrls(`${APP}\n${CHANNEL}`, { plainLinks: [APP] })).toEqual([
      CHANNEL,
    ]);
  });

  it('shows a published post’s cards in the order of its links', async () => {
    const Wrapper = jotaiWrapper(createTestStore());
    const { container } = render(
      <Wrapper>
        <ThemeProvider theme={createTheme()}>
          <CardEmbeds source={`${APP}\n${CHANNEL}`} />
        </ThemeProvider>
      </Wrapper>
    );
    const channel = await waitFor(() => {
      const found = container.querySelector('[data-qtube-channel-embed]');
      expect(found).not.toBeNull();
      return found as Element;
    });
    const app = container.querySelector('[data-qortal-app-embed]') as Element;
    expect(
      app.compareDocumentPosition(channel) & Node.DOCUMENT_POSITION_FOLLOWING
    ).toBeTruthy();
  });

  it('offers no arrows on a single card', async () => {
    renderComposer();
    await writeCards(APP);

    expect(
      screen.queryByRole('button', { name: 'Move card up' })
    ).not.toBeInTheDocument();
    expect(screen.queryByTestId('composer-card-handle')).toBeNull();
  });

  it('moves a card with the arrows and publishes that order', async () => {
    const onPost = renderComposer();
    await writeCards(APP, CHANNEL);
    expect(cardOrder()).toEqual([APP, CHANNEL]);

    const [first, second] = screen.getAllByTestId('composer-card-embed');
    expect(
      within(first).getByRole('button', { name: 'Move card up' })
    ).toBeDisabled();
    expect(
      within(second).getByRole('button', { name: 'Move card down' })
    ).toBeDisabled();

    fireEvent.click(
      within(second).getByRole('button', { name: 'Move card up' })
    );
    await waitFor(() => expect(cardOrder()).toEqual([CHANNEL, APP]));

    const text = await publishedText(onPost);
    expect(text.indexOf(CHANNEL)).toBeLessThan(text.indexOf(APP));
    expect(text.indexOf(CHANNEL)).toBeGreaterThanOrEqual(0);
  });

  it('moves a card dragged by its handle onto another', async () => {
    renderComposer();
    await writeCards(APP, CHANNEL);

    const [first, second] = screen.getAllByTestId('composer-card-embed');
    const handle = within(second).getByTestId('composer-card-handle');
    const dataTransfer = {
      effectAllowed: '',
      dropEffect: '',
      setData: vi.fn(),
      setDragImage: vi.fn(),
    };
    fireEvent.dragStart(handle, { dataTransfer });
    fireEvent.dragOver(first, { dataTransfer });
    fireEvent.drop(first, { dataTransfer });

    await waitFor(() => expect(cardOrder()).toEqual([CHANNEL, APP]));
    expect(dataTransfer.setData).toHaveBeenCalledWith(
      'application/x-torq-block',
      `card:${CHANNEL}`
    );
  });

  it('takes no drop while nothing of its own is dragged', async () => {
    renderComposer();
    await writeCards(APP, CHANNEL);

    const [first] = screen.getAllByTestId('composer-card-embed');
    const drop = createEvent.drop(first, { dataTransfer: {} });
    fireEvent(first, drop);

    expect(drop.defaultPrevented).toBe(false);
    expect(cardOrder()).toEqual([APP, CHANNEL]);
  });

  it('keeps both of two links when one starts with the other', async () => {
    const onPost = renderComposer();
    await writeCards(SHOP, APP);

    fireEvent.click(
      within(screen.getAllByTestId('composer-card-embed')[1]).getByRole(
        'button',
        { name: 'Move card up' }
      )
    );
    await waitFor(() =>
      expect(screen.getAllByTestId('composer-card-embed')).toHaveLength(2)
    );

    const text = await publishedText(onPost);
    expect(text.split(/\s+/)).toEqual([APP, SHOP]);
  });

  it('keeps the new order with three cards', async () => {
    const onPost = renderComposer();
    await writeCards(APP, CHANNEL, GROUP);

    const cards = screen.getAllByTestId('composer-card-embed');
    fireEvent.click(
      within(cards[2]).getByRole('button', { name: 'Move card up' })
    );
    fireEvent.click(
      within(screen.getAllByTestId('composer-card-embed')[1]).getByRole(
        'button',
        { name: 'Move card up' }
      )
    );

    const text = await publishedText(onPost);
    expect(text.indexOf(GROUP)).toBeLessThan(text.indexOf(APP));
    expect(text.indexOf(APP)).toBeLessThan(text.indexOf(CHANNEL));
  });

  describe('text between cards', () => {
    const type = (field: HTMLElement, text: string) => {
      field.textContent = text;
      fireEvent.input(field);
    };

    it('sorts pasted text into a field for each place', async () => {
      const onPost = renderComposer();
      type(
        screen.getByTestId('new-post-composer'),
        `Top\n\n${APP}\n\nMiddle\n\n${CHANNEL}\n\nBottom`
      );

      const between = await screen.findByTestId('composer-text-between-cards');
      await waitFor(() => expect(between).toHaveTextContent('Middle'));
      expect(screen.getByTestId('new-post-composer')).toHaveTextContent('Top');
      expect(screen.getByTestId('composer-text-after-embed')).toHaveTextContent(
        'Bottom'
      );

      expect(await publishedText(onPost)).toBe(
        `Top\n\n${APP}\n\nMiddle\n\n${CHANNEL}\n\nBottom`
      );
    });

    it('publishes text typed between two cards in its place', async () => {
      const onPost = renderComposer();
      await writeCards(APP, CHANNEL);

      type(screen.getByTestId('composer-text-between-cards'), 'In between');

      expect(await publishedText(onPost)).toBe(
        `${APP}\n\nIn between\n\n${CHANNEL}`
      );
    });

    it('moves the cards and leaves the text where it is', async () => {
      const onPost = renderComposer();
      await writeCards(APP, CHANNEL);
      type(screen.getByTestId('composer-text-between-cards'), 'In between');

      fireEvent.click(
        within(screen.getAllByTestId('composer-card-embed')[1]).getByRole(
          'button',
          { name: 'Move card up' }
        )
      );
      await waitFor(() => expect(cardOrder()).toEqual([CHANNEL, APP]));

      expect(await publishedText(onPost)).toBe(
        `${CHANNEL}\n\nIn between\n\n${APP}`
      );
    });

    it('makes a card where a link lands under the last card', async () => {
      const onPost = renderComposer();
      await writeCards(APP);

      type(
        screen.getByTestId('composer-text-after-embed'),
        `Then this\n\n${CHANNEL}\n\nAnd done`
      );

      const between = await screen.findByTestId('composer-text-between-cards');
      await waitFor(() => expect(between).toHaveTextContent('Then this'));
      expect(await publishedText(onPost)).toBe(
        `${APP}\n\nThen this\n\n${CHANNEL}\n\nAnd done`
      );
    });

    it('makes a card where a link lands between cards', async () => {
      const onPost = renderComposer();
      await writeCards(APP, CHANNEL);

      type(
        screen.getByTestId('composer-text-between-cards'),
        `One\n\n${GROUP}\n\nTwo`
      );

      await waitFor(() =>
        expect(screen.getAllByTestId('composer-card-embed')).toHaveLength(3)
      );
      expect(await publishedText(onPost)).toBe(
        `${APP}\n\nOne\n\n${GROUP}\n\nTwo\n\n${CHANNEL}`
      );
    });

    it('joins the text around a card that is removed', async () => {
      const onPost = renderComposer();
      type(
        screen.getByTestId('new-post-composer'),
        `${APP}\n\nOne\n\n${CHANNEL}\n\nTwo\n\n${GROUP}\n\nThree`
      );
      await waitFor(() =>
        expect(screen.getAllByTestId('composer-card-embed')).toHaveLength(3)
      );

      fireEvent.click(
        within(screen.getAllByTestId('composer-card-embed')[1]).getByRole(
          'button',
          { name: EMBED_DISMISS_NOTE }
        )
      );

      await waitFor(() =>
        expect(
          screen.getByTestId('composer-text-between-cards')
        ).toHaveTextContent(/One\s+Two/)
      );
      const text = await publishedText(onPost);
      expect(text.indexOf('One')).toBeLessThan(text.indexOf('Two'));
      expect(text.indexOf(GROUP)).toBeGreaterThan(text.indexOf('Two'));
      expect(text.indexOf(GROUP)).toBeLessThan(text.indexOf('Three'));
    });

    it('keeps each field’s formatting, in its own place', async () => {
      const onPost = renderComposer();
      await writeCards(APP, CHANNEL);

      const between = screen.getByTestId('composer-text-between-cards');
      between.innerHTML = 'A <b>bold</b> middle';
      fireEvent.input(between);
      type(screen.getByTestId('composer-text-after-embed'), 'Plain <end>');

      fireEvent.click(screen.getByRole('button', { name: 'Post' }));
      await waitFor(() => expect(onPost).toHaveBeenCalled());
      const content = onPost.mock.calls[0][0];
      expect(content.text).toBe(
        `${APP}\n\nA bold middle\n\n${CHANNEL}\n\nPlain <end>`
      );
      expect(splitRichCardGaps(content.richTextAfter)).toEqual([
        'A <b>bold</b> middle',
        'Plain &lt;end&gt;',
      ]);
    });

    it('opens a post to edit with its text and formatting in place', async () => {
      const onPost = vi.fn().mockResolvedValue(undefined);
      const Wrapper = jotaiWrapper(createTestStore());
      render(
        <Wrapper>
          <ThemeProvider theme={createTheme()}>
            <NewPostInput
              userName="bob"
              isEditing
              onPost={onPost}
              initialText={`Top\n\n${APP}\n\nMiddle bit\n\n${CHANNEL}\n\nBottom`}
              initialRichTextAfter={joinRichCardGaps([
                'Middle <b>bit</b>',
                'Bottom',
              ])}
            />
          </ThemeProvider>
        </Wrapper>
      );

      const between = await screen.findByTestId('composer-text-between-cards');
      await waitFor(() => expect(between.innerHTML).toContain('<b>bit</b>'));
      expect(screen.getByTestId('composer-text-after-embed')).toHaveTextContent(
        'Bottom'
      );
    });

    it('brings its text back with a draft', async () => {
      const key = replyDraftKey('POST_1');
      const render1 = () => {
        const Wrapper = jotaiWrapper(createTestStore());
        return render(
          <Wrapper>
            <ThemeProvider theme={createTheme()}>
              <NewPostInput userName="bob" isReplying draftKey={key} />
            </ThemeProvider>
          </Wrapper>
        );
      };
      const first = render1();
      await writeCards(APP, CHANNEL);
      type(screen.getByTestId('composer-text-between-cards'), 'Kept');
      first.unmount();

      render1();
      expect(
        await screen.findByTestId('composer-text-between-cards')
      ).toHaveTextContent('Kept');
      resetComposerDrafts();
    });

    it('shows a post’s text between its cards', async () => {
      const Wrapper = jotaiWrapper(createTestStore());
      const under = (index: number) => (
        <p data-testid="under">{`under ${index}`}</p>
      );
      const { container } = render(
        <Wrapper>
          <ThemeProvider theme={createTheme()}>
            <CardEmbeds source={`${APP}\n${CHANNEL}`} underCard={under} />
          </ThemeProvider>
        </Wrapper>
      );
      await screen.findAllByTestId('under');
      const app = container.querySelector('[data-qortal-app-embed]') as Element;
      const [first] = screen.getAllByTestId('under');
      const channel = container.querySelector(
        '[data-qtube-channel-embed]'
      ) as Element;
      expect(
        app.compareDocumentPosition(first) & Node.DOCUMENT_POSITION_FOLLOWING
      ).toBeTruthy();
      expect(
        first.compareDocumentPosition(channel) &
          Node.DOCUMENT_POSITION_FOLLOWING
      ).toBeTruthy();
    });

    it('keeps its places through publishing, and reads clean as plain text', () => {
      const html = joinRichCardGaps(['A <b>bold</b> one', '', 'The end']);
      const published = resolveCompatPublishedRichText(html);

      expect(splitRichCardGaps(published)).toEqual([
        'A <b>bold</b> one',
        '',
        'The end',
      ]);
      expect(visibleRichPostText(html)).toContain('A bold one');
      expect(visibleRichPostText(html)).toContain('The end');
      expect(visibleRichPostText(html)).not.toContain('torq');
      expect(hasRichFormatting(html)).toBe(true);
      expect(hasRichFormatting(joinRichCardGaps(['Plain', 'text']))).toBe(
        false
      );
    });

    it('keeps line breaks through display, and drops only what a link left', () => {
      const none = () => false;
      const every = () => true;
      expect(stripHiddenUrlsFromRichText('one<br><br>two<br>three', none)).toBe(
        'one<br><br>two<br>three'
      );
      expect(
        stripHiddenUrlsFromRichText(
          `<br>one<br>${APP}<br>${APP}<br><br>two<br>${APP}<br>`,
          every
        )
      ).toBe('one<br><br>two');
    });

    it('cuts a post’s text at its cards', () => {
      expect(
        textAroundCards(`Top\n${APP}\nOne\n${SHOP}\nTwo\n${APP}\nEnd`, [
          APP,
          SHOP,
        ])
      ).toEqual({ before: 'Top', under: ['One', 'Two\n\nEnd'] });
    });

    it('splits text being written the same way', () => {
      expect(splitBetweenCardEmbeds(`Top ${APP} One ${CHANNEL} Two`)).toEqual({
        before: 'Top',
        between: ['One'],
        after: 'Two',
        urls: [APP, CHANNEL],
      });
    });
  });
});
