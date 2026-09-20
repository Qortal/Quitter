import { describe, it, expect, vi } from 'vitest';
import { render, screen } from '@testing-library/react';
import { ThemeProvider, createTheme } from '@mui/material/styles';

vi.mock('qapp-core', () => ({
  useGlobal: () => ({ auth: { name: 'alice', address: 'ADDR' } }),
}));

vi.mock('../../components/NameSwitcher', () => ({
  NameSwitcher: () => null,
}));

import { MobileNavigation } from '../../components/MobileNavigation';
import { createTestStore, jotaiWrapper } from '../../test/jotaiTestHelpers';
import { qortalAvatarUrl } from '../../utils/mentionSearch';

describe('MobileNavigation', () => {
  it('uses the current account avatar on the Profile button', () => {
    const Wrapper = jotaiWrapper(createTestStore());
    render(
      <Wrapper>
        <ThemeProvider theme={createTheme()}>
          <MobileNavigation />
        </ThemeProvider>
      </Wrapper>
    );

    const profile = screen.getByLabelText('Profile', { hidden: true });
    const avatar = profile.querySelector('img');
    expect(avatar).toHaveAttribute(
      'src',
      expect.stringContaining(qortalAvatarUrl('alice'))
    );
  });
});
