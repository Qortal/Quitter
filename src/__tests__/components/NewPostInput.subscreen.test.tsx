import { describe, it, expect, vi, beforeEach } from 'vitest';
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
  beforeEach(() => {
    vi.clearAllMocks();
    qortalRequestMock.mockResolvedValue({
      videoReference: {
        name: 'Alice',
        identifier: 'qtube_vid_hello_abc',
        service: 'VIDEO',
      },
      title: 'Hello from Subscreen',
    });
    (globalThis as unknown as { qortalRequest: typeof qortalRequestMock }).qortalRequest =
      qortalRequestMock;
  });

  it('embeds a pasted Subscreen title link as a playable video attachment', async () => {
    renderComposer();
    const editor = screen.getByTestId('new-post-composer');
    editor.textContent =
      'Watch qortal://APP/Subscreen/title/DOCUMENT/Alice/qtube_vid_hello_abc_metadata';
    fireEvent.input(editor);

    await waitFor(() => {
      expect(qortalRequestMock).toHaveBeenCalledWith({
        action: 'FETCH_QDN_RESOURCE',
        name: 'Alice',
        service: 'DOCUMENT',
        identifier: 'qtube_vid_hello_abc_metadata',
      });
    });

    await waitFor(() => {
      expect(screen.getByTestId('subscreen-embed')).toBeInTheDocument();
      expect(screen.getByText('Hello from Subscreen')).toBeInTheDocument();
    });
    expect(screen.queryByRole('button', { name: 'Watch now' })).toBeNull();
    expect(screen.getAllByTestId('subscreen-avatar').length).toBeGreaterThan(0);
    expect(
      screen.getByRole('button', { name: 'Watch in Subscreen' })
    ).toBeInTheDocument();
    expect(showSuccess).toHaveBeenCalledWith('Subscreen video attached');
    expect(editor.textContent).not.toContain('qortal://APP/Subscreen');
  });
});
