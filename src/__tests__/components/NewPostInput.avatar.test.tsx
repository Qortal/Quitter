import { describe, it, expect, vi } from 'vitest';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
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
import {
  postableGroupIdsAtom,
  privateGroupsAtom,
  subscriptionGroupIdsAtom,
} from '../../state/global/profile';
import type { PrivateGroup } from '../../utils/privateGroups';
import { stubImageLoading } from '../../test/fakeImage';
import { resetGroupKeyChecks } from '../../hooks/useGroupKeyCheck';
import { KEY_NOT_YOURS } from '../../utils/groupEncryption';

const group = (over: Partial<PrivateGroup>): PrivateGroup => ({
  groupId: 7,
  groupName: 'Mansion',
  description: '',
  owner: 'ADDR',
  ownerName: 'esmeralda',
  memberCount: 4,
  ...over,
});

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
          [privateGroupsAtom, [group({})]],
          [subscriptionGroupIdsAtom, []],
          [postableGroupIdsAtom, [7]],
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

  it('offers the private groups you may post to, and posts to the one picked', async () => {
    const onPost = vi.fn();
    const Wrapper = jotaiWrapper(
      createTestStore([
        [
          privateGroupsAtom,
          [group({}), group({ groupId: 8, groupName: 'Alice paid' })],
        ],
        [subscriptionGroupIdsAtom, [8]],
        // Alice's subscription group is hers to post in.
        [postableGroupIdsAtom, [7]],
      ])
    );
    render(
      <Wrapper>
        <ThemeProvider theme={createTheme()}>
          <NewPostInput userName="alice" onPost={onPost} />
        </ThemeProvider>
      </Wrapper>
    );

    await userEvent.click(screen.getByRole('combobox'));
    expect(
      screen.getByText('Private groups: only members can read')
    ).toBeInTheDocument();
    expect(screen.queryByRole('option', { name: /Alice paid/ })).toBeNull();
    await userEvent.click(screen.getByRole('option', { name: /Mansion/ }));
    expect(screen.getByRole('combobox')).toHaveAccessibleName(
      'Only members of Mansion'
    );

    const editor = screen.getByTestId('new-post-composer');
    editor.textContent = 'Members only';
    fireEvent.input(editor);
    fireEvent.click(screen.getByRole('button', { name: 'Post' }));
    await waitFor(() => expect(onPost).toHaveBeenCalled());
    expect(onPost.mock.calls[0][0].groupId).toBe(7);
  });

  it('says why, and holds Post, when Hub cannot open the group key', async () => {
    resetGroupKeyChecks();
    // Hub's answer when the key was made before you joined.
    const qortalRequest = vi.fn(async () => {
      throw { error: 'Unable to decrypt', message: 'Unable to decrypt' };
    });
    vi.stubGlobal('qortalRequest', qortalRequest);
    try {
      const Wrapper = jotaiWrapper(
        createTestStore([
          [privateGroupsAtom, [group({})]],
          [subscriptionGroupIdsAtom, []],
          [postableGroupIdsAtom, [7]],
        ])
      );
      render(
        <Wrapper>
          <ThemeProvider theme={createTheme()}>
            <NewPostInput userName="alice" />
          </ThemeProvider>
        </Wrapper>
      );
      const editor = screen.getByTestId('new-post-composer');
      editor.textContent = 'Members only';
      fireEvent.input(editor);
      expect(screen.getByRole('button', { name: 'Post' })).toBeEnabled();

      await userEvent.click(screen.getByRole('combobox'));
      await userEvent.click(screen.getByRole('option', { name: /Mansion/ }));

      expect(await screen.findByRole('alert')).toHaveTextContent(KEY_NOT_YOURS);
      expect(screen.getByRole('button', { name: 'Post' })).toBeDisabled();
      expect(qortalRequest).toHaveBeenCalledWith(
        expect.objectContaining({
          action: 'ENCRYPT_QORTAL_GROUP_DATA',
          groupId: 7,
        })
      );

      // Public needs no key.
      await userEvent.click(screen.getByRole('combobox'));
      await userEvent.click(screen.getByRole('option', { name: /Public/ }));
      await waitFor(() =>
        expect(screen.queryByTestId('group-key-problem')).toBeNull()
      );
      expect(screen.getByRole('button', { name: 'Post' })).toBeEnabled();
    } finally {
      vi.unstubAllGlobals();
    }
  });

  it('has no audience choice without a group to post to', () => {
    const Wrapper = jotaiWrapper(
      createTestStore([
        [privateGroupsAtom, [group({})]],
        [subscriptionGroupIdsAtom, [7]],
        [postableGroupIdsAtom, []],
      ])
    );
    render(
      <Wrapper>
        <ThemeProvider theme={createTheme()}>
          <NewPostInput userName="alice" />
        </ThemeProvider>
      </Wrapper>
    );
    expect(screen.queryByRole('combobox')).toBeNull();
  });
});
