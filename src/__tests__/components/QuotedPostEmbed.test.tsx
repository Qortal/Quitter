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
