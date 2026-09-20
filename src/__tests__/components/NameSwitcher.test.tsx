import { describe, it, expect, vi, beforeEach } from 'vitest';
import { fireEvent, render, screen } from '@testing-library/react';
import { ThemeProvider, createTheme } from '@mui/material/styles';
import { MemoryRouter } from 'react-router-dom';

vi.mock('qapp-core', () => ({
  useGlobal: vi.fn(),
  useAuth: vi.fn(),
  showError: vi.fn(),
  showSuccess: vi.fn(),
}));

import { useGlobal, useAuth } from 'qapp-core';
import { NameSwitcher } from '../../components/NameSwitcher';
import { userNamesAtom } from '../../state/global/userNames';
import { createTestStore, jotaiWrapper } from '../../test/jotaiTestHelpers';

function renderSwitcher(names: string[]) {
  vi.mocked(useGlobal).mockReturnValue({
    auth: {
      address: 'addr',
      name: names[0],
      primaryName: names[0],
    },
    lists: { deleteList: vi.fn() },
  } as any);
  vi.mocked(useAuth).mockReturnValue({
    switchName: vi.fn(),
  } as any);

  vi.stubGlobal(
    'fetch',
    vi.fn(async () => ({
      ok: true,
      json: async () => names.map((name) => ({ name })),
    }))
  );

  const store = createTestStore([[userNamesAtom, names]]);
  const Wrapper = jotaiWrapper(store);

  return render(
    <MemoryRouter>
      <Wrapper>
        <ThemeProvider theme={createTheme()}>
          <NameSwitcher />
        </ThemeProvider>
      </Wrapper>
    </MemoryRouter>
  );
}

describe('NameSwitcher', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    vi.unstubAllGlobals();
  });

  it('shows avatars for each name in the selection menu', async () => {
    renderSwitcher(['alice', 'bob']);

    fireEvent.click(screen.getByRole('button', { name: /@alice/i }));

    expect(await screen.findByAltText('bob avatar')).toHaveAttribute(
      'src',
      expect.stringContaining('/arbitrary/IMAGE/bob/qortal_avatar')
    );
    const aliceAvatars = screen.getAllByAltText('alice avatar');
    expect(aliceAvatars.length).toBeGreaterThanOrEqual(2);
    expect(
      aliceAvatars.every((img) =>
        img.getAttribute('src')?.includes('/arbitrary/IMAGE/alice/qortal_avatar')
      )
    ).toBe(true);
  });

  it('ellipsizes long chosen names and points the menu arrow up', () => {
    renderSwitcher(['biohackerscorner.com']);

    const name = screen.getByText('@biohackerscorner.com');
    expect(name).toHaveStyle({
      overflow: 'hidden',
      textOverflow: 'ellipsis',
      whiteSpace: 'nowrap',
    });
    expect(name).toHaveAttribute('title', '@biohackerscorner.com');
    expect(screen.getByTestId('KeyboardArrowUpIcon')).toBeInTheDocument();
  });
});
