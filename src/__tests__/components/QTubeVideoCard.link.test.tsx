import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen } from '@testing-library/react';
import { ThemeProvider, createTheme } from '@mui/material/styles';

vi.mock('qapp-core', () => ({
  useGlobal: () => ({ auth: { name: 'Carol' } }),
  showError: vi.fn(),
  showSuccess: vi.fn(),
  hashWordWithoutPublicSalt: async () => 'ggyhmFrFgwxipY1YMKUd',
  objectToBase64: async (value: unknown) => btoa(JSON.stringify(value)),
}));

// The player has its own tests; here, where it is told to start.
const players = vi.hoisted(() => [] as Array<{ startAt?: number }>);
vi.mock('../../components/InlinePostVideo', () => ({
  InlinePostVideo: (props: { startAt?: number }) => {
    players.push(props);
    return <div data-testid="inline-player" />;
  },
}));

import { QTubeVideoCard } from '../../components/QTubeVideoCard';
import { createTestStore, jotaiWrapper } from '../../test/jotaiTestHelpers';
import type { VideoMetadataDocument } from '../../hooks/useVideoMetadata';

const ID = 'qtube_vid_project-hail-mary-2026_ryTGo2_metadata';
const LINK = `qortal://APP/Q-Tube/video/Simon%20James/${ID}?t=90`;
const qortalRequest = vi.fn(async (request: { action: string }) =>
  request.action === 'SEARCH_QDN_RESOURCES' ? [] : true
);

function renderCard(metadata: Partial<VideoMetadataDocument>, link?: string) {
  const Wrapper = jotaiWrapper(createTestStore());
  return render(
    <Wrapper>
      <ThemeProvider theme={createTheme()}>
        <QTubeVideoCard
          channel="Simon James"
          metadataIdentifier={ID}
          metadata={
            {
              title: 'Project Hail Mary',
              videoReference: {
                name: 'Simon James',
                identifier: 'qtube_vid_project-hail-mary-2026_ryTGo2',
                service: 'VIDEO',
              },
              ...metadata,
            } as VideoMetadataDocument
          }
          link={link}
        />
      </ThemeProvider>
    </Wrapper>
  );
}

beforeEach(() => {
  players.length = 0;
  qortalRequest.mockClear();
  vi.stubGlobal('qortalRequest', qortalRequest);
  vi.stubGlobal(
    'fetch',
    vi.fn(async () => new Response('[]'))
  );
});

afterEach(() => {
  vi.unstubAllGlobals();
});

describe('QTubeVideoCard and the posted link', () => {
  it('opens the link exactly as posted and starts where it says', async () => {
    renderCard({ category: 3 }, LINK);
    expect(screen.getByTestId('qtube-start')).toHaveTextContent(
      'Starts at 1:30'
    );
    expect(players[players.length - 1]?.startAt).toBe(90);
    fireEvent.click(screen.getByRole('button', { name: 'Watch on Q-Tube' }));
    expect(qortalRequest).toHaveBeenCalledWith({
      action: 'OPEN_NEW_TAB',
      qortalLink: LINK,
    });
  });

  it('without a link, opens the video and starts at the beginning', () => {
    renderCard({ category: 3 });
    expect(screen.queryByTestId('qtube-start')).toBeNull();
    expect(players[players.length - 1]?.startAt).toBeUndefined();
    fireEvent.click(screen.getByRole('button', { name: 'Watch on Q-Tube' }));
    expect(qortalRequest).toHaveBeenCalledWith({
      action: 'OPEN_NEW_TAB',
      qortalLink: `qortal://APP/Q-Tube/video/Simon%20James/${ID}`,
    });
  });

  it('shows a film as the film card, still opening the posted link', () => {
    renderCard({ category: 1, subcategory: 107, duration: 9360 }, LINK);
    const card = screen.getByTestId('qtube-film-card');
    expect(card).toHaveTextContent('Project Hail Mary');
    expect(card).toHaveTextContent('Film');
    expect(screen.getByTestId('qtube-start')).toHaveTextContent(
      'Starts at 1:30'
    );
    fireEvent.click(screen.getByRole('button', { name: 'Watch on Q-Tube' }));
    expect(qortalRequest).toHaveBeenCalledWith({
      action: 'OPEN_NEW_TAB',
      qortalLink: LINK,
    });
  });
});
