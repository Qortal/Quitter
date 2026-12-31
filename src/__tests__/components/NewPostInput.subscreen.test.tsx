import { afterEach, describe, it, expect, vi, beforeEach } from 'vitest';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { ThemeProvider, createTheme } from '@mui/material/styles';

const showSuccess = vi.fn();

vi.mock('qapp-core', () => ({
  showError: vi.fn(),
  showSuccess: (...args: unknown[]) => showSuccess(...args),
  objectToBase64: async (value: unknown) => JSON.stringify(value),
  useGlobal: () => ({
    auth: { name: 'bob' },
    lists: { fetchResourcesResultsOnly: async () => [] },
  }),
  usePublish: () => ({
    publishMultipleResources: async () => undefined,
  }),
}));

vi.mock('../../hooks/useMediaInfo', () => ({
  useMediaInfo: () => ({ isHEVC: () => false }),
}));

vi.mock('../../hooks/useVideoMetadata', () => ({
  useVideoMetadata: () => ({
    videosWithMetadata: [
      {
        metadataIdentifier: 'qtube_vid_hello_abc_metadata',
        metadataName: 'Alice',
        metadata: {
          title: 'Hello from Subscreen',
          videoImage: 'data:image/png;base64,abc',
        },
        videoUrl: '/arbitrary/VIDEO/Alice/qtube_vid_hello_abc',
      },
    ],
    isLoading: false,
  }),
}));

import { NewPostInput } from '../../components/NewPostInput';
import { createTestStore, jotaiWrapper } from '../../test/jotaiTestHelpers';
import { resetQTubeShareData } from '../../utils/qtubeShareData';

const qortalRequestMock = vi.fn();

function renderComposer() {
  const Wrapper = jotaiWrapper(createTestStore());
  return render(
    <Wrapper>
      <ThemeProvider theme={createTheme()}>
        <NewPostInput userName="bob" />
      </ThemeProvider>
    </Wrapper>
  );
}

describe('NewPostInput Subscreen paste', () => {
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  beforeEach(() => {
    vi.clearAllMocks();
    resetQTubeShareData();
    qortalRequestMock.mockResolvedValue(null);
    (globalThis as unknown as { qortalRequest: typeof qortalRequestMock }).qortalRequest =
      qortalRequestMock;
    vi.stubGlobal(
      'fetch',
      vi.fn(async (url: string) => {
        if (url.startsWith('/arbitrary/resources/search')) {
          // The title's document; no ratings.
          const found = url.includes('subscreen_rating_')
            ? []
            : [{ name: 'Alice', identifier: 'qtube_vid_hello_abc_metadata', size: 500 }];
          return new Response(JSON.stringify(found));
        }
        if (url.startsWith('/arbitrary/DOCUMENT/Alice/')) {
          return new Response(
            JSON.stringify({
              title: 'Hello from Subscreen',
              category: 1,
              subcategory: 102,
              duration: 5400,
              videoReference: {
                name: 'Alice',
                identifier: 'qtube_vid_hello_abc',
                service: 'VIDEO',
              },
            })
          );
        }
        return new Response('[]');
      })
    );
  });

  it('shows a pasted Subscreen title as its card, not as the post’s video', async () => {
    renderComposer();
    const editor = screen.getByTestId('new-post-composer');
    const link =
      'qortal://APP/Subscreen/title/DOCUMENT/Alice/qtube_vid_hello_abc_metadata';
    editor.textContent = `Watch ${link}`;
    fireEvent.input(editor);

    const card = await screen.findByTestId('qtube-film-card');
    expect(await screen.findByText('Hello from Subscreen')).toBeInTheDocument();
    expect(card).toHaveTextContent('Comedy');
    expect(card).toHaveTextContent('1h 30m');
    expect(screen.getAllByTestId('subscreen-avatar').length).toBeGreaterThan(0);
    expect(
      screen.getByRole('button', { name: 'Watch in Subscreen' })
    ).toBeInTheDocument();
    // Not attached as a video: nothing was fetched through Hub for it.
    expect(showSuccess).not.toHaveBeenCalled();
    expect(screen.queryByTestId('composer-video')).toBeNull();
    await waitFor(() => {
      expect(editor.textContent).not.toContain('qortal://APP/Subscreen');
    });
  });
});
