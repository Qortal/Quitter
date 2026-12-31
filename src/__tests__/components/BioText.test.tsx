import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { ThemeProvider, createTheme } from '@mui/material/styles';
import { releaseCopiedWebLink } from '../../utils/copiedLinkNotice';

const showSuccess = vi.fn();
const showError = vi.fn();
const copyToClipboard = vi.fn();

vi.mock('qapp-core', () => ({
  showSuccess: (...args: unknown[]) => showSuccess(...args),
  showError: (...args: unknown[]) => showError(...args),
}));

vi.mock('../../utils/clipboard', () => ({
  copyToClipboard: (...args: unknown[]) => copyToClipboard(...args),
}));

const fetchQortalAppMetadata = vi.fn();
vi.mock('../../utils/qortalAppMetadata', () => ({
  fetchQortalAppMetadata: (...args: unknown[]) =>
    fetchQortalAppMetadata(...args),
}));

import { BioText } from '../../components/BioText';

const qortalRequestMock = vi.fn();

function renderBio(text: string) {
  return render(
    <ThemeProvider theme={createTheme()}>
      <BioText text={text} />
    </ThemeProvider>
  );
}

describe('BioText', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    releaseCopiedWebLink();
    qortalRequestMock.mockResolvedValue(undefined);
    fetchQortalAppMetadata.mockResolvedValue(null);
    (
      globalThis as unknown as { qortalRequest: typeof qortalRequestMock }
    ).qortalRequest = qortalRequestMock;
  });

  it('highlights qortal and https links', () => {
    renderBio('Visit qortal://APP/Quitter and https://example.com');

    const app = screen.getByRole('link', { name: 'Open Quitter in a new tab' });
    expect(app).toHaveAttribute('data-torq-bio-link', 'qortal');
    expect(app).toHaveAttribute('data-torq-bio-app', 'app');
    expect(app).toHaveTextContent('QuitterQ-App');
    expect(screen.getByText('https://example.com')).toHaveAttribute(
      'data-torq-bio-link',
      'https'
    );
  });

  it('opens qortal:// links in a new tab', async () => {
    const user = userEvent.setup();
    renderBio('Open qortal://APP/Quitter now');

    await user.click(screen.getByText('Quitter'));

    expect(qortalRequestMock).toHaveBeenCalledWith({
      action: 'OPEN_NEW_TAB',
      qortalLink: 'qortal://APP/Quitter',
    });
    expect(copyToClipboard).not.toHaveBeenCalled();
  });

  it("shows a website link with the site's title", async () => {
    fetchQortalAppMetadata.mockResolvedValue({ title: 'Simon’s corner' });
    renderBio('Life long learner.\n\nqortal://WEBSITE/Simon%20James');

    const site = await screen.findByRole('link', {
      name: 'Open Simon’s corner in a new tab',
    });
    expect(fetchQortalAppMetadata).toHaveBeenCalledWith(
      'WEBSITE',
      'Simon James'
    );
    expect(site).toHaveAttribute('data-torq-bio-app', 'website');
    expect(site).toHaveAttribute('title', 'qortal://WEBSITE/Simon%20James');
    expect(site).toHaveTextContent('Simon’s cornerWebsite');
  });

  it('leaves out the label when the title already names it', async () => {
    fetchQortalAppMetadata.mockResolvedValue({ title: 'Simon James Website' });
    renderBio('qortal://WEBSITE/Simon%20James');

    const site = await screen.findByRole('link', {
      name: 'Open Simon James Website in a new tab',
    });
    expect(site.textContent).toBe('Simon James Website');
  });

  it('keeps other qortal links as plain links', () => {
    renderBio('Join qortal://use-group/action-join/groupid-5');

    expect(
      screen.getByText('qortal://use-group/action-join/groupid-5')
    ).toHaveAttribute('data-torq-bio-link', 'qortal');
  });

  it('preserves Enter line breaks and extra spaces', () => {
    renderBio('Hello\n  world');

    const bio = document.querySelector('[data-torq-bio-text]');
    expect(bio).toHaveStyle({ whiteSpace: 'pre-wrap' });
    expect(bio?.textContent).toBe('Hello\n  world');
  });

  it('copies https:// links and shows the copied notice once', async () => {
    const user = userEvent.setup();
    renderBio('See https://example.com/path');

    const link = screen.getByText('https://example.com/path');
    await user.click(link);
    await user.click(link);

    expect(copyToClipboard).toHaveBeenCalledTimes(1);
    expect(copyToClipboard).toHaveBeenCalledWith('https://example.com/path');
    expect(showSuccess).toHaveBeenCalledTimes(1);
    expect(showSuccess).toHaveBeenCalledWith(
      'Link copied. Open it in a web browser.'
    );
    expect(qortalRequestMock).not.toHaveBeenCalled();
  });
});
