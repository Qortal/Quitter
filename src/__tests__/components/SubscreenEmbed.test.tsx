import { describe, it, expect, vi, beforeEach } from 'vitest';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { ThemeProvider, createTheme } from '@mui/material/styles';
import { createTestStore, jotaiWrapper } from '../../test/jotaiTestHelpers';
import { resetQdnResourceCaches } from '../../utils/qdnResourceSearch';
import { subscreenRatingIdentifier } from '../../utils/subscreenRating';
import { canTabSwipeFrom } from '../../utils/tabSwipe';

const publishMultipleResources = vi.fn(async () => undefined);
const fetchResourcesResultsOnly = vi.fn(async () => [] as unknown[]);
const showError = vi.fn();
const showSuccess = vi.fn();

vi.mock('qapp-core', () => ({
  showError: (...args: unknown[]) => showError(...args),
  showSuccess: (...args: unknown[]) => showSuccess(...args),
  objectToBase64: async (value: unknown) =>
    btoa(unescape(encodeURIComponent(JSON.stringify(value)))),
  useGlobal: () => ({
    auth: { name: 'Simon James' },
    lists: { fetchResourcesResultsOnly },
  }),
  usePublish: () => ({ publishMultipleResources }),
}));

import { SubscreenEmbed } from '../../components/SubscreenEmbed';

const url =
  'qortal://APP/Subscreen/title/DOCUMENT/Simon%20James/qtube_vid_bugonia-2025_yNyTSj_metadata';
const ref = {
  service: 'DOCUMENT',
  name: 'Simon James',
  identifier: 'qtube_vid_bugonia-2025_yNyTSj_metadata',
};

function renderEmbed() {
  const Wrapper = jotaiWrapper(createTestStore());
  return render(
    <Wrapper>
      <ThemeProvider theme={createTheme()}>
        <SubscreenEmbed
          url={url}
          playback={{
            title: 'Bugonia',
            description: 'A strange comedy.',
            duration: 7080,
            category: 1,
            subcategory: 102,
            poster: 'data:image/png;base64,abc',
            resource: {
              name: 'Simon James',
              service: 'VIDEO',
              identifier: 'qtube_vid_bugonia',
            },
          }}
        />
      </ThemeProvider>
    </Wrapper>
  );
}

describe('SubscreenEmbed', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    resetQdnResourceCaches();
    fetchResourcesResultsOnly.mockResolvedValue([
      {
        name: 'Ada',
        identifier: subscreenRatingIdentifier(ref),
        metadata: { description: 'score:6' },
      },
    ]);
    (
      globalThis as unknown as { qortalRequest: typeof vi.fn }
    ).qortalRequest = vi.fn(async () => ({
      title: 'Bugonia',
      fullDescription: 'A strange comedy.',
      category: 1,
      subcategory: 102,
      duration: 7080,
      videoReference: {
        name: 'Simon James',
        identifier: 'qtube_vid_bugonia',
        service: 'VIDEO',
      },
    }));
  });

  it('shows the title, the Subscreen average, and Watch in Subscreen', async () => {
    renderEmbed();

    expect(screen.getByText('Bugonia')).toBeInTheDocument();
    expect(screen.getByText(/Movies · Comedy/)).toBeInTheDocument();
    expect(screen.getByText('A strange comedy.')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Watch now' })).toBeNull();
    expect(
      screen.getByRole('button', { name: 'Watch in Subscreen' })
    ).toBeInTheDocument();
    expect(screen.getAllByTestId('subscreen-avatar').length).toBeGreaterThan(0);

    await waitFor(() => {
      expect(screen.getByText('/ 10 · 1 vote')).toBeInTheDocument();
    });
    expect(screen.getByText('6.0')).toBeInTheDocument();
  });

  it('publishes a Subscreen rating document when a score is chosen', async () => {
    renderEmbed();
    await waitFor(() => {
      expect(screen.getByText('6.0')).toBeInTheDocument();
    });

    fireEvent.click(screen.getByRole('button', { name: 'Rate 8 out of 10' }));

    await waitFor(() => {
      expect(publishMultipleResources).toHaveBeenCalledTimes(1);
    });
    const [resources] = publishMultipleResources.mock.calls[0];
    expect(resources[0]).toMatchObject({
      name: 'Simon James',
      service: 'DOCUMENT',
      identifier: 'subscreen_rating_ddb3e3e1af3bb53e',
      title: 'Rating 8/10',
      description:
        'title:Simon James:qtube_vid_bugonia-2025_yNyTSj_metadata score:8',
      filename: 'rating.json',
    });
    expect(showSuccess).toHaveBeenCalledWith('Rating saved');
  });

  it('highlights every score from 1 through the one under the pointer', () => {
    renderEmbed();
    const buttons = Array.from({ length: 10 }, (_, index) =>
      screen.getByRole('button', { name: `Rate ${index + 1} out of 10` })
    );
    buttons.forEach((button, index) => {
      button.getBoundingClientRect = () =>
        ({
          left: index * 20,
          right: index * 20 + 18,
          top: 0,
          bottom: 20,
          width: 18,
          height: 20,
          x: index * 20,
          y: 0,
          toJSON() {
            return {};
          },
        }) as DOMRect;
    });

    fireEvent.pointerDown(buttons[2], { clientX: 50, pointerId: 1 });
    fireEvent.pointerMove(window, { clientX: 150, pointerId: 1 });

    for (const score of [1, 2, 3, 4, 5, 6, 7, 8]) {
      expect(
        screen.getByRole('button', { name: `Rate ${score} out of 10` })
      ).toHaveAttribute('aria-pressed', 'true');
    }
    expect(
      screen.getByRole('button', { name: 'Rate 9 out of 10' })
    ).toHaveAttribute('aria-pressed', 'false');
  });

  it('keeps a drag along the scores from swiping the profile tab', () => {
    renderEmbed();
    const score = screen.getByRole('button', { name: 'Rate 4 out of 10' });
    expect(canTabSwipeFrom(score, document.body)).toBe(false);
  });
});
