import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, fireEvent, render, screen, within } from '@testing-library/react';
import { ThemeProvider, createTheme } from '@mui/material/styles';
import { QortalAppEmbeds } from '../../components/QortalAppEmbed';
import { StandardEmbedCard } from '../../components/StandardEmbedCard';
import { resetHubAppRatingCache } from '../../utils/hubAppRating';
import { resetQortalAppMetadataCache } from '../../utils/qortalAppMetadata';
import { resetTqc1Cache } from '../../utils/tqc1Qdn';
import {
  loadEmbedCard,
  resetTqe1Cache,
  type Tqe1Card,
  type Tqe1EmbedCard,
} from '../../utils/tqe1';

vi.mock('qapp-core', () => ({
  useGlobal: () => ({
    auth: { name: 'alice', address: 'Qalice', publicKey: 'pk-alice' },
  }),
  showError: vi.fn(),
  showSuccess: vi.fn(),
}));

const LINK = 'qortal://APP/Q-Pics/photo/Alice/pic_1';
const PNG = 'data:image/png;base64,iVBORw0KGgo=';
const MANIFEST = {
  tqe: 1,
  routes: [
    {
      path: 'photo/{name}/{id}',
      resource: {
        service: 'DOCUMENT',
        name: '{name}',
        identifier: ['{id}_meta', '{id}'],
      },
      card: 'image',
      fields: {
        title: '$.title',
        text: '$.caption',
        image: 'qortal://IMAGE/{name}/{id}',
        kicker: '$.album',
      },
      comments: true,
    },
  ],
};

let manifest: unknown = MANIFEST;
const qortalRequest = vi.fn(async (params: Record<string, unknown>) => {
  const { action, service } = params;
  if (action === 'SEARCH_QDN_RESOURCES') {
    if (service === 'JSON') {
      return [{ name: 'Q-Pics', service: 'JSON', identifier: 'tqe1' }];
    }
    if (service === 'DOCUMENT' && params.identifier === 'pic_1_meta') {
      return [{ name: 'Alice', service, identifier: 'pic_1_meta', size: 300 }];
    }
    if (service === 'APP') {
      return [
        {
          name: 'Q-Pics',
          service,
          metadata: { title: 'Q-Pics', description: 'Photos on Qortal' },
        },
      ];
    }
    return [];
  }
  if (action === 'FETCH_QDN_RESOURCE') {
    if (service === 'JSON') return manifest;
    if (service === 'DOCUMENT') {
      return {
        title: 'Sunset over the bay',
        caption: 'Shot from the pier at 21:40.',
        album: 'Summer',
      };
    }
  }
  return null;
});

function renderEmbeds(source: string) {
  return render(
    <ThemeProvider theme={createTheme()}>
      <QortalAppEmbeds source={source} />
    </ThemeProvider>
  );
}

function renderCard(
  card: Partial<Tqe1Card>,
  extra: Partial<Tqe1EmbedCard> = {}
) {
  const embed: Tqe1EmbedCard = {
    card: {
      kind: 'item',
      title: 'Launch stream',
      text: null,
      image: null,
      kicker: null,
      badge: null,
      duration: null,
      author: 'Simon James',
      ...card,
    },
    appName: 'Q-Live',
    link: 'qortal://APP/Q-Live/watch/Simon%20James/vid_1',
    publisher: 'Simon James',
    comments: null,
    ...extra,
  };
  return render(
    <ThemeProvider theme={createTheme()}>
      <StandardEmbedCard embed={embed} />
    </ThemeProvider>
  );
}

beforeEach(() => {
  resetTqe1Cache();
  resetTqc1Cache();
  resetQortalAppMetadataCache();
  resetHubAppRatingCache();
  manifest = MANIFEST;
  (globalThis as unknown as { qortalRequest: unknown }).qortalRequest =
    qortalRequest;
  vi.stubGlobal(
    'fetch',
    vi.fn(async () => ({
      ok: false,
      status: 404,
      json: async () => ({}),
      text: async () => '',
    }))
  );
});

afterEach(() => {
  vi.unstubAllGlobals();
});

describe('a link to an app with a tqe1 manifest', () => {
  it('shows the card the manifest describes, with an Open button', async () => {
    renderEmbeds(`Look ${LINK}`);
    // The app card shows while the manifest loads.
    expect(document.querySelector('[data-qortal-app-embed]')).not.toBeNull();

    expect(await screen.findByText('Sunset over the bay')).toBeInTheDocument();
    expect(
      screen.getByText('Shot from the pier at 21:40.')
    ).toBeInTheDocument();
    expect(document.querySelector('[data-qortal-app-embed]')).toBeNull();

    const card = screen.getByTestId('standard-embed-card');
    expect(within(card).getByText('Q-Pics')).toBeInTheDocument();
    expect(within(card).getByText('Summer')).toBeInTheDocument();
    expect(
      card.querySelector('img[src^="/arbitrary/IMAGE/Alice/pic_1"]')
    ).not.toBeNull();
    // The item's own comment thread.
    expect(
      within(card).getByTestId('tqc1-comments-button')
    ).toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: 'Open in Q-Pics' }));
    expect(qortalRequest).toHaveBeenCalledWith({
      action: 'OPEN_NEW_TAB',
      qortalLink: LINK,
    });
  });

  it('keeps the app card when no route matches the link', async () => {
    manifest = {
      tqe: 1,
      routes: [{ path: 'album/{name}', fields: { title: '{name}' } }],
    };
    renderEmbeds(`Look ${LINK}`);
    await act(async () => {
      expect(await loadEmbedCard(LINK)).toBeNull();
    });

    expect(await screen.findByText('Photos on Qortal')).toBeInTheDocument();
    expect(
      screen.getByRole('button', { name: 'Open Q-App' })
    ).toBeInTheDocument();
    expect(screen.queryByTestId('standard-embed-card')).toBeNull();
    expect(qortalRequest).toHaveBeenCalledWith(
      expect.objectContaining({
        action: 'FETCH_QDN_RESOURCE',
        service: 'JSON',
        identifier: 'tqe1',
      })
    );
  });

  it('asks no manifest for a link to the app itself', async () => {
    renderEmbeds('Look qortal://APP/Q-Pics');
    expect(await screen.findByText('Photos on Qortal')).toBeInTheDocument();
    expect(qortalRequest).not.toHaveBeenCalledWith(
      expect.objectContaining({ service: 'JSON' })
    );
  });
});

describe('the card', () => {
  it('shows the length and the badge on a video’s picture', () => {
    renderCard({
      kind: 'video',
      image: 'qortal://THUMBNAIL/Simon%20James/vid_1',
      badge: 'Live',
      duration: 3725,
    });
    const picture = screen.getByTestId('standard-embed-picture');
    expect(within(picture).getByText('1:02:05')).toBeInTheDocument();
    expect(within(picture).getByText('Live')).toBeInTheDocument();
    expect(picture.querySelector('img')).toHaveAttribute(
      'src',
      '/arbitrary/THUMBNAIL/Simon%20James/vid_1?async=true'
    );
    expect(screen.queryByTestId('tqc1-comments-button')).toBeNull();
  });

  it('waits for a QDN picture, then moves the length under the title', () => {
    renderCard({
      kind: 'audio',
      image: 'qortal://IMAGE/Simon%20James/cover_1',
      badge: 'New',
      duration: 125,
    });
    const main = () =>
      screen
        .getByTestId('standard-embed-picture')
        .querySelector('img:not([aria-hidden])') as HTMLImageElement;
    fireEvent.error(main());
    expect(main()).toHaveAttribute(
      'src',
      '/arbitrary/IMAGE/Simon%20James/cover_1'
    );
    fireEvent.error(main());

    expect(screen.queryByTestId('standard-embed-picture')).toBeNull();
    expect(screen.getByText('2:05')).toBeInTheDocument();
    expect(screen.getByText('New')).toBeInTheDocument();
  });

  it('shows a square picture for audio, and no length for an image', () => {
    renderCard({ kind: 'audio', image: PNG });
    expect(
      screen.getByTestId('standard-embed-picture').querySelectorAll('img')
    ).toHaveLength(2);
    renderCard({ kind: 'image', image: PNG, duration: 60, title: 'Still' });
    expect(screen.queryByText('1:00')).toBeNull();
  });

  it('shows another app’s text as text, never as markup', () => {
    renderCard({
      title: '<img src=x onerror=alert(1)>',
      text: '<b>bold</b>',
      author: 'The <i>band</i>',
    });
    expect(
      screen.getByText('<img src=x onerror=alert(1)>')
    ).toBeInTheDocument();
    expect(screen.getByText('<b>bold</b>')).toBeInTheDocument();
    expect(screen.getByText('The <i>band</i>')).toBeInTheDocument();
    expect(document.querySelector('img[src="x"], b, i')).toBeNull();
  });
});
