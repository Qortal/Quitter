import { beforeEach, describe, expect, it, vi } from 'vitest';
import {
  cleanup,
  fireEvent,
  render,
  screen,
  waitFor,
  within,
} from '@testing-library/react';
import { ThemeProvider, createTheme } from '@mui/material/styles';
import { MemoryRouter, useLocation } from 'react-router-dom';

vi.mock('qapp-core', () =>
  import('../../test/qappCoreMock').then((m) => m.qappCoreModuleMock())
);

const counts = vi.hoisted(() => ({ likes: 0, replies: 0 }));

vi.mock('../../hooks/useLikes', () => ({
  useLikes: () => ({ count: counts.likes, likers: [], isLoading: false }),
}));
vi.mock('../../hooks/useRevReplies', () => ({
  useRevReplies: () => ({ count: counts.replies }),
  useWaitingRevReplies: () => [],
}));
vi.mock('../../utils/revQdn', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../../utils/revQdn')>()),
  fetchRevDocument: vi.fn(),
}));

import { useGlobal } from 'qapp-core';
import { CardEmbed, cardEmbedUrls } from '../../components/CardEmbeds';
import {
  revShareAge,
  revShareCaption,
} from '../../components/revs/RevShareCard';
import { resetRevArchives } from '../../hooks/useUserRevArchive';
import { revViewerAtom } from '../../state/global/revs';
import { revsHiddenAtom } from '../../state/global/settings';
import { createTestStore, jotaiWrapper } from '../../test/jotaiTestHelpers';
import { makeGlobalMock } from '../../test/qappCoreMock';
import type { RevDocument } from '../../utils/revLayers';
import { fetchRevDocument } from '../../utils/revQdn';

const URL = 'qortal://APP/Torq/rev/ann/rev_1';
const CREATED = Date.now() - 3 * 60 * 60 * 1000;

function revDocument(overrides: Partial<RevDocument> = {}): RevDocument {
  return {
    version: 1,
    name: 'ann',
    createdAt: CREATED,
    media: {
      type: 'video',
      service: 'VIDEO',
      identifier: 'rev_1_m',
      mimeType: 'video/mp4',
      width: 1080,
      height: 1920,
      durationMs: 12_000,
    },
    poster: {
      service: 'IMAGE',
      identifier: 'rev_1_p',
      width: 360,
      height: 640,
    },
    frame: {
      background: 'blur',
      media: { x: 540, y: 960, scale: 1, rotation: 0 },
    },
    durationMs: 12_000,
    layers: [
      {
        id: 't1',
        type: 'text',
        z: 1,
        x: 540,
        y: 400,
        scale: 1,
        rotation: 0,
        text: 'Sunset ride',
        style: 'strong',
        color: '#ffffff',
        background: 'none',
        align: 'center',
        size: 72,
      },
    ],
    mentions: [],
    ...overrides,
  } as RevDocument;
}

function Where() {
  const location = useLocation();
  return (
    <output data-testid="where">{location.pathname + location.search}</output>
  );
}

function renderCard(
  revsHidden = false,
  onDismiss?: (url: string) => void,
  routed = false
) {
  vi.mocked(useGlobal).mockReturnValue(
    makeGlobalMock({ authName: 'viewer' }) as unknown as ReturnType<
      typeof useGlobal
    >
  );
  const store = createTestStore([[revsHiddenAtom, revsHidden]]);
  const Wrapper = jotaiWrapper(store);
  const card = (
    <Wrapper>
      <ThemeProvider theme={createTheme()}>
        <CardEmbed url={URL} onDismiss={onDismiss} />
      </ThemeProvider>
    </Wrapper>
  );
  render(
    routed ? (
      <MemoryRouter initialEntries={['/']}>
        {card}
        <Where />
      </MemoryRouter>
    ) : (
      card
    )
  );
  return store;
}

function withCaption(text: string) {
  const document = revDocument();
  const [layer] = document.layers;
  return revDocument({ layers: [{ ...layer, text } as typeof layer] });
}

describe('RevShareCard', () => {
  beforeEach(() => {
    resetRevArchives();
    counts.likes = 4;
    counts.replies = 2;
    vi.mocked(fetchRevDocument).mockReset();
    vi.mocked(fetchRevDocument).mockResolvedValue(revDocument());
  });

  it('counts a Rev link among a post’s cards', () => {
    expect(cardEmbedUrls(`Look at this\n${URL}`)).toEqual([URL]);
  });

  it('shows the Rev, not a plain app card, with what it says and who posted it', async () => {
    renderCard();
    const card = screen.getByTestId('rev-share-card');
    expect(screen.queryByText('Open App')).toBeNull();
    expect(
      await within(card).findByTestId('rev-share-caption')
    ).toHaveTextContent('Sunset ride');
    expect(card).toHaveTextContent('ann');
    expect(card).toHaveTextContent('3h');
    expect(within(card).getByTestId('rev-share-length')).toHaveTextContent(
      '0:12'
    );
    const stats = within(card).getByTestId('rev-share-stats');
    expect(within(stats).getByLabelText('4 likes')).toHaveTextContent('4');
    expect(within(stats).getByLabelText('2 replies')).toHaveTextContent('2');
    // Its captions are drawn on the poster too.
    expect(within(card).getByTestId('rev-share-layers')).toBeInTheDocument();
    expect(fetchRevDocument).toHaveBeenCalledWith('ann', 'rev_1');
  });

  it('opens All Revs from its Rev mark, not the Rev', async () => {
    const store = renderCard();
    await screen.findByTestId('rev-share-caption');
    fireEvent.click(screen.getByRole('button', { name: 'All Revs' }));
    expect(store.get(revViewerAtom)).toMatchObject({
      people: [{ name: 'ann', revs: [{ identifier: 'rev_1' }] }],
      startIdentifier: 'rev_1',
      openGrid: true,
    });
  });

  it('offers Watch on a video Rev and Full screen on a photo one', async () => {
    renderCard();
    const card = screen.getByTestId('rev-share-card');
    await within(card).findByTestId('rev-share-caption');
    expect(card).toHaveTextContent('Watch');
    expect(card).not.toHaveTextContent('Full screen');
    cleanup();

    vi.mocked(fetchRevDocument).mockResolvedValue(
      revDocument({
        media: {
          type: 'image',
          service: 'IMAGE',
          identifier: 'rev_1_m',
          mimeType: 'image/jpeg',
          width: 1080,
          height: 1920,
        },
      } as Partial<RevDocument>)
    );
    resetRevArchives();
    renderCard();
    const photo = screen.getByTestId('rev-share-card');
    await within(photo).findByTestId('rev-share-caption');
    expect(photo).toHaveTextContent('Full screen');
    expect(photo).not.toHaveTextContent('Watch');
  });

  it.each([
    ['on', false],
    ['off', true],
  ])('plays the Rev when tapped with Revs %s', async (_label, hidden) => {
    const store = renderCard(hidden);
    await screen.findByTestId('rev-share-caption');
    fireEvent.click(
      screen.getByRole('button', { name: 'Watch video Rev by ann' })
    );
    expect(store.get(revViewerAtom)).toMatchObject({
      people: [
        {
          name: 'ann',
          revs: [
            {
              name: 'ann',
              identifier: 'rev_1',
              created: CREATED,
              type: 'video',
              durationMs: 12_000,
            },
          ],
        },
      ],
      startName: 'ann',
      startIdentifier: 'rev_1',
    });
  });

  it('plays from anywhere on the card', async () => {
    const store = renderCard();
    await screen.findByTestId('rev-share-caption');
    fireEvent.click(screen.getByTestId('rev-share-stats'));
    expect(store.get(revViewerAtom)?.startIdentifier).toBe('rev_1');
  });

  it('says when the Rev can’t be found, and tries again', async () => {
    vi.mocked(fetchRevDocument).mockResolvedValueOnce(null);
    renderCard();
    expect(
      await screen.findByText("This Rev isn't available right now.")
    ).toBeInTheDocument();
    expect(screen.queryByTestId('rev-share-stats')).toBeNull();

    fireEvent.click(screen.getByRole('button', { name: 'Try again' }));
    expect(await screen.findByTestId('rev-share-caption')).toHaveTextContent(
      'Sunset ride'
    );
    expect(fetchRevDocument).toHaveBeenCalledTimes(2);
  });

  it('shows @names with their picture and #tags it can open, not playing the Rev', async () => {
    vi.mocked(fetchRevDocument).mockResolvedValue(
      withCaption('@{Biohackers Corner}\n#BESTSELLER')
    );
    const store = renderCard(false, undefined, true);
    const caption = await screen.findByTestId('rev-share-caption');
    expect(caption).not.toHaveTextContent('{');
    const mention = caption.querySelector(
      '[data-torq-mention="Biohackers Corner"]'
    ) as HTMLElement;
    expect(mention).toHaveTextContent('Biohackers Corner');

    fireEvent.click(
      within(caption).getByRole('button', { name: '#BESTSELLER' })
    );
    expect(screen.getByTestId('where')).toHaveTextContent(
      '/search/hashtags?q=BESTSELLER'
    );
    fireEvent.click(mention);
    expect(screen.getByTestId('where')).toHaveTextContent(
      '/user/Biohackers%20Corner'
    );
    expect(store.get(revViewerAtom)).toBeNull();
  });

  it('leaves a post being written alone when a name or tag on it is tapped', async () => {
    vi.mocked(fetchRevDocument).mockResolvedValue(withCaption('#sunset @ann'));
    renderCard(false, vi.fn(), true);
    const caption = await screen.findByTestId('rev-share-caption');
    fireEvent.click(within(caption).getByRole('button', { name: '#sunset' }));
    fireEvent.click(caption.querySelector('[data-torq-mention="ann"]')!);
    expect(screen.getByTestId('where')).toHaveTextContent(/^\/$/);
  });

  it('can be taken off a post being written, leaving the link', async () => {
    const onDismiss = vi.fn();
    const store = renderCard(false, onDismiss);
    fireEvent.click(
      screen.getByRole('button', {
        name: 'This removes the card. The link stays in your text.',
      })
    );
    expect(onDismiss).toHaveBeenCalledWith(URL);
    expect(store.get(revViewerAtom)).toBeNull();
    await waitFor(() => expect(fetchRevDocument).toHaveBeenCalled());
  });
});

describe('revShareCaption', () => {
  it('never cuts a name with spaces in two', () => {
    const document = withCaption(`${'word '.repeat(34)}@{Biohackers Corner}`);
    const caption = revShareCaption(document);
    expect(caption.endsWith('word…')).toBe(true);
    expect(caption).not.toContain('@{');
  });

  it('joins the captions and shortens a long one', () => {
    expect(revShareCaption(null)).toBe('');
    const long = 'word '.repeat(60).trim();
    const document = revDocument({
      layers: [
        ...revDocument().layers,
        { ...revDocument().layers[0], id: 't2', text: long },
      ],
    });
    const caption = revShareCaption(document);
    expect(caption.startsWith('Sunset ride\nword word')).toBe(true);
    expect(Array.from(caption)).toHaveLength(180);
    expect(caption.endsWith('…')).toBe(true);
  });
});

describe('revShareAge', () => {
  const now = new Date('2026-11-11T12:00:00Z').getTime();
  it('says how long ago, then the date', () => {
    expect(revShareAge(now - 20_000, now)).toBe('now');
    expect(revShareAge(now - 5 * 60_000, now)).toBe('5m');
    expect(revShareAge(now - 3 * 3_600_000, now)).toBe('3h');
    expect(revShareAge(now - 2 * 86_400_000, now)).toBe('2d');
    expect(revShareAge(now - 30 * 86_400_000, now)).not.toMatch(/\d+[mhd]$/);
  });
});
