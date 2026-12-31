import { describe, it, expect, vi } from 'vitest';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { ThemeProvider, createTheme } from '@mui/material/styles';

vi.mock('../../utils/qortalAppMetadata', () => ({
  fetchQortalAppMetadata: vi.fn(async (_service: string, name: string) => ({
    name,
    title: name === 'Q-Tube' ? 'Q-Tube Video' : name,
  })),
}));

import { RichPostText } from '../../components/RichPostText';

const handlers = () => ({
  onHashtagClick: vi.fn(),
  onMentionClick: vi.fn(),
  onLinkClick: vi.fn(),
  onLinkContextMenu: vi.fn(),
  onQortalLinkClick: vi.fn(),
  shouldHideUrl: () => false,
});

describe('inline mentions in post text', () => {
  it('shows a mentioned name with their picture, in the run of the text', () => {
    const props = handlers();
    const { container } = render(
      <ThemeProvider theme={createTheme()}>
        <RichPostText
          html="<b>Thanks @{Qortal Justin} for this</b>"
          {...props}
        />
      </ThemeProvider>
    );

    const mention = container.querySelector('[data-torq-mention]');
    expect(mention).toHaveAttribute('data-torq-mention', 'Qortal Justin');
    // The picture stands in for the @.
    expect(mention).toHaveTextContent(/^Q?Qortal Justin$/);
    expect(mention).toHaveAttribute('aria-label', '@Qortal Justin');
    expect(mention?.querySelector('img, .MuiAvatar-root')).not.toBeNull();
    fireEvent.click(mention!);
    expect(props.onMentionClick).toHaveBeenCalledWith(
      expect.anything(),
      '@{Qortal Justin}'
    );
  });

  it('shows a Q-App link as its icon and title, and opens it on a tap', async () => {
    const props = handlers();
    const { container } = render(
      <ThemeProvider theme={createTheme()}>
        <RichPostText
          html="<b>Watch it on qortal://APP/Q-Tube. Or the deep link qortal://APP/Q-Share/file/x</b>"
          {...props}
        />
      </ThemeProvider>
    );

    const chip = await screen.findByRole('link', { name: /Open Q-Tube Video/ });
    expect(chip).toHaveAttribute('data-torq-inline-app', 'app');
    expect(chip).toHaveTextContent('Q-Tube Video');
    expect(container.textContent).toContain('Q-Tube Video. Or');
    // A link into an app keeps its address.
    expect(container.textContent).toContain('qortal://APP/Q-Share/file/x');
    fireEvent.click(chip);
    expect(props.onQortalLinkClick).toHaveBeenCalledWith(
      expect.anything(),
      'qortal://APP/Q-Tube'
    );
  });

  it('shows a widget link as its icon and title, opening its page in Hub', async () => {
    const PAGE =
      'qortal://use-app-page/APP/Simon%20James?identifier=go-widget-news';
    const WIDGET = 'qortal://APP/Simon%20James?identifier=go-widget-news';
    const request = vi.fn(async (params: { action: string }) =>
      params.action === 'SEARCH_QDN_RESOURCES'
        ? [
            {
              name: 'Simon James',
              identifier: 'go-widget-news',
              metadata: { title: 'Daily News', tags: ['go-widget'] },
            },
          ]
        : true
    );
    (globalThis as { qortalRequest?: unknown }).qortalRequest = request;
    const props = handlers();
    render(
      <ThemeProvider theme={createTheme()}>
        <RichPostText html={`Add ${WIDGET} to Home`} {...props} />
      </ThemeProvider>
    );

    const chip = await screen.findByRole('link', {
      name: 'Open Daily News, Widget',
    });
    expect(chip).toHaveAttribute('data-torq-inline-app', 'widget');
    fireEvent.click(chip);
    await waitFor(() =>
      expect(request).toHaveBeenCalledWith({
        action: 'OPEN_NEW_TAB',
        qortalLink: PAGE,
      })
    );
    expect(props.onQortalLinkClick).not.toHaveBeenCalled();

    // A Hub that can't open widget pages refuses the link: the widget opens.
    request.mockImplementation(
      async (params: { action: string; qortalLink?: string }) => {
        if (params.qortalLink === PAGE) throw new Error('Invalid link');
        return true;
      }
    );
    fireEvent.click(chip);
    await waitFor(() =>
      expect(request).toHaveBeenCalledWith({
        action: 'OPEN_NEW_TAB',
        qortalLink: WIDGET,
      })
    );
    delete (globalThis as { qortalRequest?: unknown }).qortalRequest;
  });
});
