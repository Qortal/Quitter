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

vi.mock('../../components/CardEmbeds', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../../components/CardEmbeds')>()),
  CardEmbed: ({ url }: { url: string }) => (
    <div data-testid="card-embed">{url}</div>
  ),
}));

vi.mock('../../components/PostPoll', () => ({
  PostPoll: ({
    postId,
    poll,
    isAuthor,
  }: {
    postId: string;
    poll: { options: { id: string; text: string }[] };
    isAuthor?: boolean;
  }) => (
    <div data-testid="post-poll" data-post-id={postId} data-author={String(isAuthor)}>
      {poll.options.map((option) => option.text).join(' / ')}
    </div>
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
    (globalThis as unknown as { qortalRequest: typeof qortalRequestMock }).qortalRequest =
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

  it("shows the quoted post's poll to vote on, not just the word Poll", async () => {
    qortalRequestMock.mockResolvedValue({
      text: 'Which one?',
      timestamp: 1,
      name: 'carol',
      poll: {
        options: [
          { id: 'a', text: 'Tea' },
          { id: 'b', text: 'Coffee' },
        ],
      },
    });
    renderEmbeds('qortal://APP/Torq/post/carol/POST_7');

    const poll = await screen.findByTestId('post-poll');
    expect(screen.getByTestId('quoted-post-card')).toContainElement(poll);
    expect(poll).toHaveTextContent('Tea / Coffee');
    // Votes count on the quoted post, and its readers are not its author.
    expect(poll).toHaveAttribute('data-post-id', 'POST_7');
    expect(poll).toHaveAttribute('data-author', 'false');
    expect(screen.queryByText('Poll')).not.toBeInTheDocument();
  });

  it("shows the quoted post's Q-Podcasts player card, not its link", async () => {
    const episode = 'qortal://APP/Q-Podcasts/episode/BigPicture/podcast_ep_42';
    qortalRequestMock.mockResolvedValue({
      text: `Listen to this one ${episode}`,
      timestamp: 1,
      name: 'BigPicture',
    });
    renderEmbeds('qortal://APP/Torq/post/BigPicture/POST_3');

    const card = await screen.findByTestId('card-embed');
    expect(screen.getByTestId('quoted-cards')).toContainElement(card);
    expect(card).toHaveTextContent(episode);
    expect(screen.getByText('Listen to this one')).toBeInTheDocument();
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
