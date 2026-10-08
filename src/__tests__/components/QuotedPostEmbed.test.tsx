import { describe, it, expect, vi, beforeEach } from 'vitest';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { ThemeProvider, createTheme } from '@mui/material/styles';

vi.mock('qapp-core', () => ({
  useGlobal: () => ({ auth: { name: 'alice' } }),
  showError: vi.fn(),
  showSuccess: vi.fn(),
  objectToBase64: vi.fn(),
  EnumCollisionStrength: { HIGH: 14, LOW: 8 },
  QortalMetadata: {},
}));

// The players and file cards are tested on their own; here, what reaches them.
vi.mock('../../components/PostAttachments', () => ({
  PostAttachments: ({
    attachments,
  }: {
    attachments: { filename: string; mimeType?: string }[];
  }) => (
    <ul data-testid="post-attachments">
      {attachments.map((attachment) => (
        <li key={attachment.filename}>
          {attachment.filename} {attachment.mimeType}
        </li>
      ))}
    </ul>
  ),
}));

vi.mock('../../components/QuotedPostMedia', () => ({
  QuotedPostMedia: () => null,
}));

import { QuotedPostEmbeds } from '../../components/QuotedPostEmbed';

const qortalRequestMock = vi.fn();

function renderEmbeds(source: string, onOpen?: (id: string, name: string) => void) {
  return render(
    <ThemeProvider theme={createTheme()}>
      <QuotedPostEmbeds source={source} onOpen={onOpen} />
    </ThemeProvider>
  );
}

describe('QuotedPostEmbeds', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    qortalRequestMock.mockResolvedValue({
      text: 'Quoted body',
      timestamp: 1,
      name: 'alice',
    });
    (global as unknown as { qortalRequest: typeof qortalRequestMock }).qortalRequest =
      qortalRequestMock;
  });

  it('fetches and shows a preview for a copied post link', async () => {
    const onOpen = vi.fn();
    renderEmbeds('See qortal://APP/Quitter/post/alice/POST_9', onOpen);

    await waitFor(() => {
      expect(screen.getByText('Quoted body')).toBeInTheDocument();
    });

    fireEvent.click(screen.getByTestId('quoted-post-card'));
    expect(onOpen).toHaveBeenCalledWith('POST_9', 'alice');
  });

  it('plays and opens the quoted post\'s files instead of showing their links', async () => {
    const song =
      'qortal://use-embed/ATTACHMENT?name=alice&service=FILE&identifier=qshare_file_song_A1&mimeType=audio%2Fx-m4a&fileName=song.m4a';
    const pdf =
      'qortal://use-embed/ATTACHMENT?name=alice&service=DOCUMENT&identifier=qshare_file_paper_B2&mimeType=application%2Fpdf&fileName=paper.pdf';
    qortalRequestMock.mockResolvedValue({
      text: `This was my vibe for today. ${song}\n${pdf}`,
      timestamp: 1,
      name: 'alice',
    });
    renderEmbeds('Its this! qortal://APP/Torq/post/alice/POST_9');

    await waitFor(() => {
      expect(
        screen.getByText('This was my vibe for today.')
      ).toBeInTheDocument();
    });
    const card = screen.getByTestId('quoted-post-card');
    expect(card).not.toHaveTextContent('use-embed');
    const files = screen.getByTestId('post-attachments');
    expect(card).toContainElement(files);
    expect(files).toHaveTextContent('song.m4a audio/x-m4a');
    expect(files).toHaveTextContent('paper.pdf application/pdf');
  });

  it('skips the current post self-link', () => {
    render(
      <ThemeProvider theme={createTheme()}>
        <QuotedPostEmbeds
          source="qortal://APP/Torq/post/bob/POST_1"
          excludeName="bob"
          excludeIdentifier="POST_1"
        />
      </ThemeProvider>
    );
    expect(screen.queryByTestId('quoted-post-card')).not.toBeInTheDocument();
  });
});
