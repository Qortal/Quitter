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
    (
      global as unknown as { qortalRequest: typeof qortalRequestMock }
    ).qortalRequest = qortalRequestMock;
  });

  it('highlights qortal and https links', () => {
    renderBio('Visit qortal://APP/Quitter and https://example.com');

    expect(screen.getByText('qortal://APP/Quitter')).toHaveAttribute(
      'data-torq-bio-link',
      'qortal'
    );
    expect(screen.getByText('https://example.com')).toHaveAttribute(
      'data-torq-bio-link',
      'https'
    );
  });

  it('opens qortal:// links in a new tab', async () => {
    const user = userEvent.setup();
    renderBio('Open qortal://APP/Quitter now');

    await user.click(screen.getByText('qortal://APP/Quitter'));

    expect(qortalRequestMock).toHaveBeenCalledWith({
      action: 'OPEN_NEW_TAB',
      qortalLink: 'qortal://APP/Quitter',
    });
    expect(copyToClipboard).not.toHaveBeenCalled();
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
