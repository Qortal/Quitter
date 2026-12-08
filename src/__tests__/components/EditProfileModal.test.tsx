import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen } from '@testing-library/react';
import { ThemeProvider, createTheme } from '@mui/material/styles';

const getBalance = vi.hoisted(() => vi.fn(async () => 1));

vi.mock('qapp-core', () => ({
  useGlobal: vi.fn(),
  objectToBase64: vi.fn(),
  usePublish: () => ({
    updatePublish: vi.fn(),
    publishMultipleResources: vi.fn(),
  }),
  showError: vi.fn(),
  showSuccess: vi.fn(),
  useQortBalance: () => ({ value: 1, getBalance }),
}));

import { useGlobal } from 'qapp-core';
import { makeGlobalMock } from '../../test/qappCoreMock';
import { createTestStore, jotaiWrapper } from '../../test/jotaiTestHelpers';
import { EditProfileModal } from '../../components/EditProfileModal';
import { profileDataAtom } from '../../state/global/profile';

function renderModal(
  open: boolean,
  currentProfile: { bio: string } | null
) {
  vi.mocked(useGlobal).mockReturnValue(
    makeGlobalMock({ authName: 'alice' }) as ReturnType<typeof useGlobal>
  );
  const store = createTestStore([
    [profileDataAtom, currentProfile || { bio: '' }],
  ]);
  const Wrapper = jotaiWrapper(store);

  const view = (isOpen: boolean) => (
    <Wrapper>
      <ThemeProvider theme={createTheme()}>
        <EditProfileModal
          open={isOpen}
          onClose={vi.fn()}
          currentProfile={currentProfile}
        />
      </ThemeProvider>
    </Wrapper>
  );

  const result = render(view(open));
  return {
    ...result,
    reopen: () => result.rerender(view(true)),
  };
}

describe('EditProfileModal', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('asks for a fresh balance as it opens, not while closed', () => {
    const { reopen } = renderModal(false, { bio: 'Hello' });
    expect(getBalance).not.toHaveBeenCalled();
    reopen();
    expect(getBalance).toHaveBeenCalledTimes(1);
  });

  it('opens with the existing bio instead of a blank field', () => {
    const { reopen } = renderModal(false, { bio: 'Hello from Alice' });
    reopen();
    expect(screen.getByLabelText(/Bio/i)).toHaveValue('Hello from Alice');
  });
});
