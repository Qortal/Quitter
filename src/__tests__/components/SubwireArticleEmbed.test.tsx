import { describe, it, expect, vi, beforeEach } from 'vitest';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { ThemeProvider, createTheme } from '@mui/material/styles';
import { SubwireArticleEmbeds } from '../../components/SubwireArticleEmbed';
import { resetSubwirePreviewCache } from '../../utils/subwireLinks';

const publicationLink =
  'qortal://APP/SubWire/publication/JonahQ/7l1NGsWiY0SgPb-eEGFM7-T60ZadsfPsbLTh-53qmcEK52mrIPme-v1';

const qortalRequestMock = vi.fn();

function renderEmbeds(source: string) {
  return render(
    <ThemeProvider theme={createTheme()}>
      <SubwireArticleEmbeds source={source} />
    </ThemeProvider>
  );
}

describe('SubwireArticleEmbeds', () => {
  beforeEach(() => {
    resetSubwirePreviewCache();
    qortalRequestMock.mockReset();
    qortalRequestMock.mockResolvedValue({
      title: 'Why Qortal Matters',
      subtitle: 'A short deck',
      name: 'JonahQ',
      timestamp: 1_700_000_000_000,
      coverImage: { name: 'cover.webp', src: 'UklGRmVtYmVkZGVkLXdlYnA=' },
    });
    (
      global as unknown as { qortalRequest: typeof qortalRequestMock }
    ).qortalRequest = qortalRequestMock;
  });

  it('renders a SubWire article preview and opens it in a new tab', async () => {
    renderEmbeds(`Read ${publicationLink}`);

    await waitFor(() => {
      expect(screen.getByText('Why Qortal Matters')).toBeInTheDocument();
    });
    expect(screen.getByText('SubWire')).toBeInTheDocument();
    expect(screen.getByText('A short deck')).toBeInTheDocument();
    expect(screen.getByText(/JonahQ/)).toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: 'Read article' }));
    await waitFor(() => {
      expect(qortalRequestMock).toHaveBeenCalledWith({
        action: 'OPEN_NEW_TAB',
        qortalLink: publicationLink,
      });
    });
  });

  it('renders nothing when the post has no SubWire article', () => {
    const { container } = renderEmbeds('Just a regular post');
    expect(container).toBeEmptyDOMElement();
  });
});
