import { describe, it, expect, vi, beforeEach } from 'vitest';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { ThemeProvider, createTheme } from '@mui/material/styles';

vi.mock('qapp-core', () => ({
  useGlobal: () => ({ auth: { name: 'alice', address: 'Qalice' } }),
  showSuccess: vi.fn(),
  showError: vi.fn(),
}));

import { MediaEmbedText } from '../../components/MediaEmbedCard';

const qortalRequest = vi.fn();

function renderText(description: string, linkDescription: boolean) {
  return render(
    <ThemeProvider theme={createTheme()}>
      <MediaEmbedText
        title="Notes"
        description={description}
        linkDescription={linkDescription}
      />
    </ThemeProvider>
  );
}

describe('MediaEmbedText links', () => {
  beforeEach(() => {
    qortalRequest.mockReset();
    qortalRequest.mockResolvedValue(true);
    (globalThis as { qortalRequest?: typeof qortalRequest }).qortalRequest =
      qortalRequest;
  });

  it('makes Q-Blog description links live', async () => {
    renderText(
      'Part two: qortal://APP/Q-Blog/alice/notes/2. Chat in qortal://use-group/action-join/groupid-7…',
      true
    );

    fireEvent.click(
      screen.getByRole('link', { name: 'qortal://APP/Q-Blog/alice/notes/2' })
    );
    await waitFor(() => {
      expect(qortalRequest).toHaveBeenCalledWith({
        action: 'OPEN_NEW_TAB',
        qortalLink: 'qortal://APP/Q-Blog/alice/notes/2',
      });
    });

    fireEvent.click(
      screen.getByRole('link', {
        name: 'qortal://use-group/action-join/groupid-7',
      })
    );
    await waitFor(() => {
      expect(qortalRequest).toHaveBeenCalledWith({
        action: 'JOIN_GROUP',
        groupId: 7,
      });
    });
  });

  it('leaves other cards as plain text', () => {
    renderText('See qortal://APP/Q-Tube', false);
    expect(screen.queryByRole('link')).not.toBeInTheDocument();
  });
});
