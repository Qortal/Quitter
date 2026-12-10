import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  fireEvent,
  render,
  screen,
  waitFor,
  within,
} from '@testing-library/react';
import { ThemeProvider, createTheme } from '@mui/material/styles';
import { showSuccess } from 'qapp-core';
import { TorqStandardDialog } from '../../components/torqStandard/TorqStandardDialog';
import {
  STANDARD_CODE,
  STANDARD_PAGES,
  agentBrief,
  fileAsMarkdown,
} from '../../components/torqStandard/standardDocs';

vi.mock('qapp-core', () => ({
  showSuccess: vi.fn(),
  showError: vi.fn(),
}));

const writeText = vi.fn();

function renderDialog(onClose = vi.fn()) {
  render(
    <ThemeProvider theme={createTheme({ palette: { mode: 'dark' } })}>
      <TorqStandardDialog open onClose={onClose} />
    </ThemeProvider>
  );
  return { onClose, page: () => screen.getByTestId('torq-standard-page') };
}

beforeEach(() => {
  writeText.mockReset().mockResolvedValue(undefined);
  Object.defineProperty(navigator, 'clipboard', {
    configurable: true,
    value: { writeText },
  });
  vi.mocked(showSuccess).mockClear();
});

afterEach(() => {
  Reflect.deleteProperty(navigator, 'clipboard');
});

describe('TorqStandardDialog', () => {
  it('copies the link that shares the guide', async () => {
    renderDialog();
    fireEvent.click(
      screen.getByRole('button', { name: 'Copy link to the Torq Standard' })
    );
    await waitFor(() =>
      expect(writeText).toHaveBeenCalledWith('qortal://APP/Torq/standard')
    );
    expect(showSuccess).toHaveBeenCalledWith(
      'Link copied. In a post, it shows as a card.'
    );
  });

  it('opens on the overview, with a tab for each page and the code', () => {
    const { page } = renderDialog();
    expect(screen.getAllByRole('tab').map((tab) => tab.textContent)).toEqual([
      'Overview',
      'Comments',
      'Embeds',
      'Code',
    ]);
    expect(
      within(page()).getByRole('heading', { name: 'Torq Standard' })
    ).toBeInTheDocument();
    expect(
      within(page()).getByRole('heading', { name: 'Qortal websites' })
    ).toBeInTheDocument();
    // Tables and code are drawn, not shown as Markdown.
    expect(page().querySelectorAll('table').length).toBeGreaterThan(0);
    expect(page().querySelectorAll('pre').length).toBeGreaterThan(3);
    expect(page()).not.toHaveTextContent('```');
    expect(page()).not.toHaveTextContent('| Part |');
  });

  it('shows each spec in its tab', () => {
    const { page } = renderDialog();
    fireEvent.click(screen.getByRole('tab', { name: 'Comments' }));
    expect(
      within(page()).getByRole('heading', {
        name: 'Torq Standard: Comments v1 (draft)',
      })
    ).toBeInTheDocument();
    fireEvent.click(screen.getByRole('tab', { name: 'Embeds' }));
    expect(
      within(page()).getByRole('heading', {
        name: 'Torq Standard: Embeds v1 (draft)',
      })
    ).toBeInTheDocument();
  });

  it('follows links between the pages', () => {
    const { page } = renderDialog();
    fireEvent.click(
      within(page()).getAllByRole('button', { name: 'Embeds' })[0]
    );
    expect(screen.getByRole('tab', { name: 'Embeds' })).toHaveAttribute(
      'aria-selected',
      'true'
    );
    fireEvent.click(screen.getByRole('tab', { name: 'Overview' }));
    fireEvent.click(within(page()).getByRole('button', { name: 'comments' }));
    expect(screen.getByRole('tab', { name: 'Code' })).toHaveAttribute(
      'aria-selected',
      'true'
    );
  });

  it('shows both reference modules, each with a copy button', async () => {
    const { page } = renderDialog();
    fireEvent.click(screen.getByRole('tab', { name: 'Code' }));
    for (const file of STANDARD_CODE) {
      expect(within(page()).getByText(file.file)).toBeInTheDocument();
    }
    fireEvent.click(
      within(page()).getByRole('button', {
        name: 'Copy torq-standard-embeds.mjs',
      })
    );
    await waitFor(() =>
      expect(writeText).toHaveBeenCalledWith(STANDARD_CODE[1].text.trimEnd())
    );
  });

  it('copies everything for agents', async () => {
    renderDialog();
    fireEvent.click(screen.getByRole('button', { name: 'Copy for agents' }));
    await waitFor(() => expect(writeText).toHaveBeenCalledTimes(1));
    const brief = writeText.mock.calls[0][0] as string;
    expect(brief).toBe(agentBrief());
    for (const file of [...STANDARD_PAGES, ...STANDARD_CODE]) {
      expect(brief).toContain(`File: ${file.file}`);
      expect(brief).toContain(file.text.trim().slice(0, 200));
    }
    expect(showSuccess).toHaveBeenCalledWith('Copied for agents');
  });

  it('copies the page that is open', async () => {
    renderDialog();
    fireEvent.click(screen.getByRole('tab', { name: 'Embeds' }));
    fireEvent.click(screen.getByRole('button', { name: 'Copy page' }));
    await waitFor(() =>
      expect(writeText).toHaveBeenCalledWith(fileAsMarkdown(STANDARD_PAGES[2]))
    );
    expect(showSuccess).toHaveBeenCalledWith('Embeds page copied');
  });

  it('closes from its ×', () => {
    const { onClose } = renderDialog();
    fireEvent.click(
      screen.getByRole('button', { name: 'Close Torq Standard' })
    );
    expect(onClose).toHaveBeenCalled();
  });
});

describe('agentBrief', () => {
  it('puts code in a fence longer than any backticks inside it', () => {
    const code = fileAsMarkdown({
      file: 'x.mjs',
      label: 'x',
      text: 'const a = `b`;\n// ```` four\n',
      lang: 'js',
    });
    expect(code.startsWith('`````js\n')).toBe(true);
    expect(code.endsWith('\n`````')).toBe(true);
  });
});
