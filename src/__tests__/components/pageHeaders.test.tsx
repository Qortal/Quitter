import { afterEach, describe, expect, it, vi } from 'vitest';
import { act, fireEvent, render, screen } from '@testing-library/react';
import { ThemeProvider, createTheme } from '@mui/material/styles';
import { HiddenUserNotice } from '../../components/HiddenUserNotice';
import { TrendingBar } from '../../components/TrendingBar';
import { resetScrollChrome } from '../../utils/scrollChrome';

vi.mock('../../hooks/useHashtagTrends', () => ({
  useHashtagTrends: () => ({
    trends: [{ topic: '#qortal', posts: 3 }],
    isLoading: false,
  }),
}));

/** Every rule styling this element, each with the media query it sits in. */
function rulesFor(element: Element): string[] {
  const classes = [...element.classList].filter((name) =>
    name.startsWith('css-')
  );
  const found: string[] = [];
  const visit = (rules: CSSRuleList, media: string) => {
    for (const rule of [...rules]) {
      if ('media' in rule && 'cssRules' in rule) {
        visit(
          (rule as CSSMediaRule).cssRules,
          (rule as CSSMediaRule).media.mediaText
        );
      } else if (
        'selectorText' in rule &&
        classes.some((name) =>
          (rule as CSSStyleRule).selectorText.includes(name)
        )
      ) {
        found.push(`${media} | ${rule.cssText}`);
      }
    }
  };
  for (const sheet of [...document.styleSheets]) {
    try {
      visit(sheet.cssRules, '');
    } catch {
      // A sheet from elsewhere cannot be read.
    }
  }
  return found;
}

async function scrollTo(top: number) {
  Object.defineProperty(window, 'scrollY', { configurable: true, value: top });
  fireEvent.scroll(window);
  await act(async () => {
    await new Promise((resolve) => requestAnimationFrame(resolve));
  });
}

function renderNotice() {
  render(
    <ThemeProvider theme={createTheme()}>
      <HiddenUserNotice
        userName="bob"
        onBack={vi.fn()}
        onUnhide={vi.fn()}
        onViewFeed={vi.fn()}
      />
    </ThemeProvider>
  );
  return screen.getByRole('button', { name: 'Back' })
    .parentElement as HTMLElement;
}

afterEach(async () => {
  await scrollTo(0);
  resetScrollChrome();
});

describe('page headers pinned on a phone', () => {
  it('slip away on a phone only, and stay put in a wide window', async () => {
    const header = renderNotice();
    const rules = rulesFor(header);

    expect(rules).toContainEqual(
      expect.stringMatching(
        /^\(max-width: 1000px\) \| .*\[data-hidden="true"\] \{.*transform: translateY\(calc\(-100% - 12px\)\)/
      )
    );
    expect(
      rules.filter((rule) => rule.startsWith(' | ')).join('\n')
    ).not.toContain('translateY');

    await scrollTo(200);
    await scrollTo(260);
    expect(header).toHaveAttribute('data-hidden', 'true');
    await scrollTo(220);
    expect(header).toHaveAttribute('data-hidden', 'false');
  });

  it('back their fill on a touch screen, where there is no blur', () => {
    const rules = rulesFor(renderNotice());
    expect(rules).toContainEqual(
      expect.stringMatching(
        /^\(pointer: coarse\) \| .*background: linear-gradient\(.*\) rgb\(255, 255, 255\);/
      )
    );
  });

  it('let the trending row scroll with the posts on a phone', () => {
    render(
      <ThemeProvider theme={createTheme()}>
        <TrendingBar />
      </ThemeProvider>
    );
    const bar = screen.getByText('Trending').parentElement
      ?.parentElement as HTMLElement;
    const rules = rulesFor(bar);

    expect(rules).toContainEqual(
      expect.stringMatching(/^ \| .*position: sticky/)
    );
    expect(rules).toContainEqual(
      expect.stringMatching(/^\(max-width: 1000px\) \| .*position: relative/)
    );
    expect(rules).toContainEqual(
      expect.stringMatching(/^\(pointer: coarse\) \| .*linear-gradient/)
    );
  });
});
