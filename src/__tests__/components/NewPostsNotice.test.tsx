import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, fireEvent, render, screen } from '@testing-library/react';
import { ThemeProvider, createTheme } from '@mui/material/styles';
import { NewPostsNotice } from '../../components/NewPostsNotice';

type NoticeProps = Parameters<typeof NewPostsNotice>[0];

function renderNotice(props: Partial<NoticeProps> = {}) {
  const onClick = vi.fn();
  const tree = (next: Partial<NoticeProps>) => (
    <ThemeProvider theme={createTheme()}>
      <NewPostsNotice names={['alice', 'bob']} onClick={onClick} {...next} />
    </ThemeProvider>
  );
  const view = render(tree(props));
  return {
    onClick,
    update: (next: Partial<NoticeProps>) => view.rerender(tree(next)),
  };
}

function allCss() {
  return [...document.styleSheets]
    .flatMap((sheet) => {
      try {
        return [...sheet.cssRules].map((rule) => rule.cssText);
      } catch {
        return [];
      }
    })
    .join('\n');
}

describe('NewPostsNotice', () => {
  it('keeps a desktop chip and a phone pill with avatars', () => {
    const { onClick } = renderNotice();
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

    const css = allCss();
    expect(css).toContain('@media (max-width: 1000px)');
    expect(css).toContain('position: fixed');
    expect(css).toContain('inline-flex');
    // Under the side panel, which sits at 1200.
    expect(css).toContain('z-index: 1100');

    fireEvent.click(floating);
    expect(onClick).toHaveBeenCalledOnce();
  });

  it('waits off screen while another page covers the feed', () => {
    const { update } = renderNotice({ active: false });
    expect(screen.queryByTestId('new-posts-float')).toBeNull();

    update({ active: true });
    expect(screen.getByTestId('new-posts-float')).toBeInTheDocument();

    update({ active: false });
    expect(screen.queryByTestId('new-posts-float')).toBeNull();
  });

  it('sits under the header and rises when the header slides away', () => {
    const { update } = renderNotice({ revs: true });
    const pill = screen.getByTestId('new-posts-float');
    expect(pill).not.toHaveAttribute('data-header-hidden');
    expect(pill).toHaveAttribute('data-revs');

    update({ revs: true, headerHidden: true });
    expect(pill).toHaveAttribute('data-header-hidden');

    const css = allCss();
    expect(css).toContain('translate(-50%, 71px)');
    expect(css).toContain('translate(-50%, 57px)');
    expect(css).toContain('translate(-50%, 75px)');
    expect(css).toContain('translate(-50%, 0)');
    expect(css).toContain('prefers-reduced-motion');
  });

  it('goes at once where motion cannot play', async () => {
    const { update } = renderNotice();
    update({ names: [] });
    await act(async () => {});
    expect(screen.queryByTestId('new-posts-float')).toBeNull();
    expect(screen.queryByTestId('new-posts-notice')).toBeNull();
  });

  describe('where motion can play', () => {
    let finish = () => {};
    let animate: ReturnType<typeof vi.fn>;

    beforeEach(() => {
      const finished = new Promise<void>((resolve) => {
        finish = resolve;
      });
      animate = vi.fn(() => ({ finished, cancel: vi.fn() }));
      Object.defineProperty(HTMLElement.prototype, 'animate', {
        configurable: true,
        writable: true,
        value: animate,
      });
    });

    afterEach(() => {
      delete (HTMLElement.prototype as { animate?: unknown }).animate;
    });

    it('slips away with its faces once the posts are seen', async () => {
      const { update } = renderNotice();
      const pill = screen.getByTestId('new-posts-float');
      update({ names: [] });

      expect(screen.getByTestId('new-posts-float')).toBe(pill);
      expect(pill).toHaveAttribute('data-leaving');
      expect(pill).toHaveTextContent('posted');
      expect(screen.getAllByAltText('alice').length).toBeGreaterThan(0);
      expect(animate).toHaveBeenCalledWith(
        [
          { opacity: 1, translate: '0 0' },
          { opacity: 0, translate: '0 -14px' },
        ],
        expect.objectContaining({ duration: 200 })
      );

      await act(async () => finish());
      expect(screen.queryByTestId('new-posts-float')).toBeNull();
    });

    it('stays put as it leaves while the header comes back', () => {
      const { update } = renderNotice({ headerHidden: true });
      update({ names: [], headerHidden: true });
      update({ names: [], headerHidden: false });
      expect(screen.getByTestId('new-posts-float')).toHaveAttribute(
        'data-header-hidden'
      );
    });

    it('slides in afresh when new posts come while it leaves', async () => {
      const { update } = renderNotice();
      const leaving = screen.getByTestId('new-posts-float');
      update({ names: [] });
      update({ names: ['carol'] });

      const pill = screen.getByTestId('new-posts-float');
      expect(pill).not.toBe(leaving);
      expect(pill).not.toHaveAttribute('data-leaving');
      expect(screen.getAllByAltText('carol').length).toBeGreaterThan(0);

      await act(async () => finish());
      expect(screen.getByTestId('new-posts-float')).toBe(pill);
    });
  });
});
