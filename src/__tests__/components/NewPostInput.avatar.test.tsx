import { describe, it, expect, vi } from 'vitest';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { ThemeProvider, createTheme } from '@mui/material/styles';

vi.mock('qapp-core', () => ({
  showError: vi.fn(),
  showSuccess: vi.fn(),
}));

vi.mock('../../hooks/useMediaInfo', () => ({
  useMediaInfo: () => ({ isHEVC: () => false }),
}));

vi.mock('../../hooks/useVideoMetadata', () => ({
  useVideoMetadata: () => ({ videosWithMetadata: [], isLoading: false }),
}));

import { NewPostInput } from '../../components/NewPostInput';
import { createTestStore, jotaiWrapper } from '../../test/jotaiTestHelpers';
import { qortalAvatarUrl } from '../../utils/mentionSearch';
import { subscriptionsEnabledAtom } from '../../state/global/settings';
import { ownedGroupsAtom, profileDataAtom } from '../../state/global/profile';
import { stubImageLoading } from '../../test/fakeImage';

describe('NewPostInput composer avatar', () => {
  it('fetches the logged-in user avatar next to the composer', () => {
    const Wrapper = jotaiWrapper(createTestStore());
    render(
      <Wrapper>
        <ThemeProvider theme={createTheme()}>
          <NewPostInput userName="alice" />
        </ThemeProvider>
      </Wrapper>
    );

    const avatars = screen.getAllByAltText('alice');
    expect(avatars.length).toBeGreaterThan(0);
    expect(avatars[0]).toHaveAttribute(
      'src',
      expect.stringContaining(qortalAvatarUrl('alice'))
    );
  });

  it('keeps publish on one row and uses the encrypted group avatar as the audience icon', async () => {
    const original = window.matchMedia;
    window.matchMedia = ((query: string) => ({
      matches: query.includes('1000px'),
      media: query,
      onchange: null,
      addListener() {},
      removeListener() {},
      addEventListener() {},
      removeEventListener() {},
      dispatchEvent() {
        return false;
      },
    })) as typeof window.matchMedia;
    stubImageLoading();
    vi.stubGlobal(
      'fetch',
      vi.fn(async (url: string) => {
        if (String(url).includes('/groups/7')) {
          return {
            ok: true,
            status: 200,
            json: async () => ({
              groupId: 7,
              groupName: 'Mansion',
              owner: 'ADDR',
              ownerPrimaryName: 'esmeralda',
              isOpen: false,
            }),
          };
        }
        return { ok: false, status: 404, json: async () => ({}) };
      })
    );
    try {
      const Wrapper = jotaiWrapper(
        createTestStore([
          [subscriptionsEnabledAtom, true],
          [profileDataAtom, { bio: '', groups: [7] }],
          [ownedGroupsAtom, [{ groupId: 7, groupName: 'Mansion' }]],
        ])
      );
      render(
        <Wrapper>
          <ThemeProvider theme={createTheme()}>
            <NewPostInput userName="alice" />
          </ThemeProvider>
        </Wrapper>
      );

      const post = screen.getByRole('button', { name: 'Post' });
      const icons = screen.getByRole('button', { name: 'Add attachment' });
      expect(
        post.compareDocumentPosition(icons) & Node.DOCUMENT_POSITION_PRECEDING
      ).toBeTruthy();
      expect(screen.queryByText('Public')).not.toBeInTheDocument();
      const audience = screen
        .getByRole('combobox')
        .closest('.MuiFormControl-root') as HTMLElement;
      expect(audience).toHaveStyle({ width: '64px' });

      await userEvent.click(screen.getByRole('combobox'));
      expect(
        await screen.findByRole('option', { name: /Mansion/ })
      ).toBeInTheDocument();
      await userEvent.click(screen.getByRole('option', { name: /Mansion/ }));

      const avatar = await screen.findByRole('img', { name: 'Mansion' });
      expect(avatar).toHaveAttribute(
        'src',
        expect.stringContaining('qortal_group_avatar_7')
      );
      expect(screen.getByRole('combobox')).toBeInTheDocument();
    } finally {
      window.matchMedia = original;
      vi.unstubAllGlobals();
    }
  });
});
