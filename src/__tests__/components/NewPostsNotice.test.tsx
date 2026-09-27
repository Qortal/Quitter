import { describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen } from '@testing-library/react';
import { ThemeProvider, createTheme } from '@mui/material/styles';
import { NewPostsNotice } from '../../components/NewPostsNotice';

function renderNotice() {
  const onClick = vi.fn();
  render(
    <ThemeProvider theme={createTheme()}>
      <NewPostsNotice names={['alice', 'bob']} onClick={onClick} />
    </ThemeProvider>
  );
  return onClick;
}

describe('NewPostsNotice', () => {
  it('keeps a desktop chip and a phone pill with avatars', () => {
    const onClick = renderNotice();
    const notice = screen.getByRole('button', { name: 'New posts' });
    expect(notice).toHaveAttribute('data-testid', 'new-posts-notice');
    expect(screen.getByTestId('new-posts-full')).toHaveTextContent('New posts');

    const floating = screen.getByTestId('new-posts-float');
    expect(floating).toHaveAttribute('data-testid', 'new-posts-float');
    expect(floating).toHaveTextContent('posted');
    expect(document.body.contains(floating)).toBe(true);
    expect(notice.contains(floating)).toBe(false);
    expect(screen.getAllByAltText('alice').length).toBeGreaterThan(0);
    expect(screen.getAllByAltText('bob').length).toBeGreaterThan(0);

    const css = [...document.styleSheets]
      .flatMap((sheet) => {
        try {
          return [...sheet.cssRules].map((rule) => rule.cssText);
        } catch {
          return [];
        }
      })
      .join('\n');
    expect(css).toContain('@media (max-width: 1000px)');
    expect(css).toContain('position: fixed');
    expect(css).toContain('inline-flex');

    fireEvent.click(floating);
    expect(onClick).toHaveBeenCalledOnce();
  });
});
