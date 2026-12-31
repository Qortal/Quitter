import {
  afterEach,
  beforeAll,
  beforeEach,
  describe,
  expect,
  it,
  vi,
} from 'vitest';
import { fireEvent, render, screen } from '@testing-library/react';
import { ThemeProvider, createTheme } from '@mui/material/styles';
import { createTestStore, jotaiWrapper } from '../../test/jotaiTestHelpers';

vi.mock('qapp-core', () => ({
  useGlobal: () => ({ auth: { name: 'Bob' } }),
}));

vi.mock('../../components/QortalAvatar', () => ({
  QortalAvatar: () => <span />,
}));

import { Tqc1CommentsButton } from '../../components/tqc1/Tqc1CommentsButton';
import { tqc1Subjects } from '../../utils/tqc1';
import { resetTqc1Cache } from '../../utils/tqc1Qdn';

const target = {
  subject: tqc1Subjects.qdn('DOCUMENT', 'Alice', 'article_1'),
  subjectPublisher: 'Alice',
  title: 'Notes',
};

// The panel is a lazy chunk: on a busy run, loading it on first use can
// outlast findBy's wait.
beforeAll(async () => {
  await import('../../components/tqc1/Tqc1CommentsPanel');
});

beforeEach(() => {
  resetTqc1Cache();
  (globalThis as unknown as { qortalRequest: unknown }).qortalRequest = vi.fn(
    async (params: Record<string, unknown>) =>
      params.action === 'SEARCH_QDN_RESOURCES' ? [] : true
  );
  vi.stubGlobal(
    'fetch',
    vi.fn(async () => new Response('[]'))
  );
});

afterEach(() => {
  delete (globalThis as unknown as { qortalRequest?: unknown }).qortalRequest;
  vi.unstubAllGlobals();
});

async function openSheet(inModal: boolean) {
  const Wrapper = jotaiWrapper(createTestStore());
  render(
    <Wrapper>
      <ThemeProvider theme={createTheme()}>
        <Tqc1CommentsButton target={target} inModal={inModal} />
      </ThemeProvider>
    </Wrapper>
  );
  fireEvent.click(await screen.findByTestId('tqc1-comments-button'));
  const panel = await screen.findByTestId(
    'tqc1-comments-panel',
    {},
    { timeout: 5000 }
  );
  const sheet = panel.closest('.MuiDrawer-root');
  expect(sheet).not.toBeNull();
  return getComputedStyle(sheet as HTMLElement).zIndex;
}

describe('the comments sheet on a phone', () => {
  it('opens above the dialog it was opened from', async () => {
    const theme = createTheme();
    expect(await openSheet(true)).toBe(String(theme.zIndex.modal + 1));
  });

  it('keeps a drawer’s place elsewhere', async () => {
    const theme = createTheme();
    expect(await openSheet(false)).toBe(String(theme.zIndex.drawer));
  });
});
