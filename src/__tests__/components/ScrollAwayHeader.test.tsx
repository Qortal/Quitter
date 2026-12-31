import { afterEach, describe, expect, it } from 'vitest';
import { act, fireEvent, render, screen } from '@testing-library/react';
import { ThemeProvider, createTheme } from '@mui/material/styles';
import { styled } from '@mui/system';
import { ScrollAwayHeader } from '../../components/ScrollAwayHeader';
import { PHONE_LAYOUT_MEDIA, scrollAwayHeader } from '../../styles/scrollAway';
import {
  resetScrollChrome,
  useScrollChromeHidden,
} from '../../utils/scrollChrome';

const Header = styled('div')({ position: 'sticky', top: 0 });

async function scrollTo(top: number) {
  Object.defineProperty(window, 'scrollY', { configurable: true, value: top });
  fireEvent.scroll(window);
  await act(async () => {
    await new Promise((resolve) => requestAnimationFrame(resolve));
  });
}

let titleRenders = 0;
function Title() {
  titleRenders += 1;
  return <span>Title</span>;
}

function renderHeader() {
  return render(
    <ThemeProvider theme={createTheme()}>
      <ScrollAwayHeader header={Header} data-testid="page-header">
        <Title />
      </ScrollAwayHeader>
    </ThemeProvider>
  );
}

afterEach(async () => {
  await scrollTo(0);
  resetScrollChrome();
  titleRenders = 0;
});

describe('ScrollAwayHeader', () => {
  it('slips away while you scroll down and comes back as you scroll up', async () => {
    renderHeader();
    const header = screen.getByTestId('page-header');
    expect(header).toHaveAttribute('data-hidden', 'false');
    const renders = titleRenders;

    await scrollTo(200);
    await scrollTo(260);
    expect(header).toHaveAttribute('data-hidden', 'true');

    await scrollTo(220);
    expect(header).toHaveAttribute('data-hidden', 'false');
    // Only the header itself re-renders when it flips.
    expect(titleRenders).toBe(renders);
  });

  it('opens a page with its header showing', async () => {
    let hidden = false;
    function Watcher() {
      hidden = useScrollChromeHidden();
      return null;
    }
    const view = render(<Watcher />);
    await scrollTo(200);
    await scrollTo(260);
    expect(hidden).toBe(true);

    renderHeader();
    expect(screen.getByTestId('page-header')).toHaveAttribute(
      'data-hidden',
      'false'
    );
    expect(hidden).toBe(false);
    view.unmount();
  });
});

describe('scrollAwayHeader', () => {
  it('moves everywhere by default, with the Home header motion', () => {
    const styles = scrollAwayHeader();
    expect(styles.transition).toBe(
      'transform 260ms cubic-bezier(0.2, 0.9, 0.25, 1)'
    );
    expect(styles['&[data-hidden="true"]']).toEqual({
      transform: 'translateY(calc(-100% - 12px))',
      transition: 'transform 200ms cubic-bezier(0.4, 0, 1, 1)',
      pointerEvents: 'none',
    });
    expect(styles['@media (prefers-reduced-motion: reduce)']).toEqual({
      '&, &[data-hidden="true"]': { transition: 'none' },
    });
  });

  it('can move on a phone only, leaving a wide window as it was', () => {
    const everywhere = scrollAwayHeader();
    const styles = scrollAwayHeader(PHONE_LAYOUT_MEDIA);
    expect(styles.transition).toBeUndefined();
    expect(styles['&[data-hidden="true"]']).toBeUndefined();
    expect(styles['@media (max-width: 1000px)']).toEqual({
      transition: everywhere.transition,
      '&[data-hidden="true"]': everywhere['&[data-hidden="true"]'],
    });
  });
});
