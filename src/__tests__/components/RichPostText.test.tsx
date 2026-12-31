import { describe, it, expect, vi } from 'vitest';
import { render, screen } from '@testing-library/react';
import { ThemeProvider, createTheme } from '@mui/material/styles';
import { RichPostText } from '../../components/RichPostText';

const handlers = {
  onHashtagClick: vi.fn(),
  onMentionClick: vi.fn(),
  onLinkClick: vi.fn(),
  onLinkContextMenu: vi.fn(),
  onQortalLinkClick: vi.fn(),
  shouldHideUrl: () => false,
};

describe('RichPostText', () => {
  it('renders bold, italic, underline, and both list styles', () => {
    render(
      <ThemeProvider theme={createTheme()}>
        <RichPostText
          html='<b>Bold</b> <i>Italic</i> <u>Under</u><ul data-list="disc"><li>Dot</li></ul><ul data-list="dash"><li>Dash</li></ul><ol><li>One</li></ol>'
          {...handlers}
        />
      </ThemeProvider>
    );

    expect(screen.getByText('Bold').closest('b')).not.toBeNull();
    expect(screen.getByText('Italic').closest('i')).not.toBeNull();
    expect(screen.getByText('Under').closest('u')).not.toBeNull();
    expect(screen.getByText('Dot').closest('li')).not.toBeNull();
    expect(screen.getByText('Dash').closest('ul')).toHaveAttribute(
      'data-list',
      'dash'
    );
    expect(screen.getByText('One').closest('ol')).not.toBeNull();
  });

  it('still highlights hashtags inside formatted text', () => {
    render(
      <ThemeProvider theme={createTheme()}>
        <RichPostText html="<b>See #torq</b>" {...handlers} />
      </ThemeProvider>
    );

    expect(screen.getByText('#torq')).toBeInTheDocument();
  });

  it('drops hidden attachment embeds so they do not leave empty space', () => {
    const { container } = render(
      <ThemeProvider theme={createTheme()}>
        <RichPostText
          html="<p>testo5</p><p><br></p><p>qortal://use-embed/ATTACHMENT?name=a&amp;identifier=song</p>"
          {...handlers}
          shouldHideUrl={(url) => url.includes('ATTACHMENT')}
        />
      </ThemeProvider>
    );
    expect(screen.getByText('testo5')).toBeInTheDocument();
    expect(container.querySelectorAll('p')).toHaveLength(1);
  });

  it('parses its text once, however often its card renders', () => {
    const parse = vi.spyOn(DOMParser.prototype, 'parseFromString');
    const view = (html: string) => (
      <ThemeProvider theme={createTheme()}>
        <RichPostText html={html} {...handlers} />
      </ThemeProvider>
    );
    const { rerender } = render(view('<b>Once</b> only'));
    rerender(view('<b>Once</b> only'));
    rerender(view('<b>Once</b> only'));
    expect(parse).toHaveBeenCalledTimes(1);

    rerender(view('<b>Now</b> changed'));
    expect(screen.getByText('Now').closest('b')).not.toBeNull();
    expect(parse).toHaveBeenCalledTimes(2);
    parse.mockRestore();
  });
});
