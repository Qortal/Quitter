import { describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen } from '@testing-library/react';
import { ThemeProvider, createTheme } from '@mui/material/styles';

vi.mock('qapp-core', () => ({
  useGlobal: vi.fn(),
  EnumCollisionStrength: { HIGH: 14 },
  showError: vi.fn(),
  showSuccess: vi.fn(),
}));
vi.mock('../../hooks/useRevReplies', () => ({
  useRevReplies: vi.fn(() => ({ count: 2 })),
}));

import { useGlobal } from 'qapp-core';
import { RevPostReplies } from '../../components/revs/RevPostReplies';
import { useRevReplies } from '../../hooks/useRevReplies';
import { revViewerAtom } from '../../state/global/revs';
import { createTestStore, jotaiWrapper } from '../../test/jotaiTestHelpers';
import { makeGlobalMock } from '../../test/qappCoreMock';
import type { RevPostItem } from '../../utils/revPost';

const rev: RevPostItem = {
  name: 'bob',
  identifier: 'revA',
  createdAt: 1_000,
  type: 'image',
};

function renderReplies(authName?: string) {
  vi.mocked(useGlobal).mockReturnValue({
    ...makeGlobalMock({ authName: authName ?? 'x' }),
    ...(authName ? {} : { auth: null }),
  } as never);
  const store = createTestStore([]);
  const Wrapper = jotaiWrapper(store);
  render(
    <Wrapper>
      <ThemeProvider theme={createTheme()}>
        <RevPostReplies rev={rev} />
      </ThemeProvider>
    </Wrapper>
  );
  return store;
}

describe('RevPostReplies', () => {
  it('counts the Rev’s replies and opens them, or the box, in the player', () => {
    const store = renderReplies('viewer');
    expect(vi.mocked(useRevReplies).mock.calls[0][0]).toEqual({
      name: 'bob',
      identifier: 'revA',
    });
    expect(screen.getByText('2 replies to this Rev.')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Read replies' }));
    expect(store.get(revViewerAtom)).toMatchObject({
      startIdentifier: 'revA',
      openSheet: { tab: 'replies', focus: false },
    });
    fireEvent.click(screen.getByRole('button', { name: 'Reply' }));
    expect(store.get(revViewerAtom)?.openSheet).toEqual({
      tab: 'replies',
      focus: true,
    });
  });

  it('offers no Reply without a name', () => {
    renderReplies();
    expect(screen.queryByRole('button', { name: 'Reply' })).toBeNull();
    expect(
      screen.getByRole('button', { name: 'Read replies' })
    ).toBeInTheDocument();
  });
});
