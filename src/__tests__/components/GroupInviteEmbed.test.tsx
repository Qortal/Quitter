import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { render, screen, waitFor } from '@testing-library/react';
import { ThemeProvider, createTheme } from '@mui/material/styles';
import { GroupInviteEmbeds } from '../../components/GroupInviteEmbed';
import { resetGroupMetadataCache } from '../../utils/groupMetadata';
import { createTestStore, jotaiWrapper } from '../../test/jotaiTestHelpers';
import { resolveTorqTheme, UI_THEME_HUB } from '../../styles/theme/theme';

const { authState, memberIds } = vi.hoisted(() => ({
  authState: {
    current: { name: 'bob', address: 'Qbob' } as {
      name?: string;
      address?: string;
    },
  },
  memberIds: { current: [] as number[] },
}));

vi.mock('qapp-core', () => ({
  useGlobal: () => ({ auth: authState.current }),
  showError: vi.fn(),
  showSuccess: vi.fn(),
}));

function renderEmbeds(source: string, theme = createTheme()) {
  const Wrapper = jotaiWrapper(createTestStore());
  return render(
    <Wrapper>
      <ThemeProvider theme={theme}>
        <GroupInviteEmbeds source={source} />
      </ThemeProvider>
    </Wrapper>
  );
}

describe('GroupInviteEmbeds', () => {
  beforeEach(() => {
    resetGroupMetadataCache();
    authState.current = { name: 'bob', address: 'Qbob' };
    memberIds.current = [];
    vi.unstubAllGlobals();
    vi.stubGlobal(
      'fetch',
      vi.fn(async (input: RequestInfo) => {
        const url = String(input);
        if (url === '/groups/1143') {
          return {
            ok: true,
            status: 200,
            json: async () => ({
              groupId: 1143,
              groupName: 'Qortal Friends',
              description: 'Come say hello',
              owner: 'Qowner',
              ownerPrimaryName: 'Alice',
              isOpen: true,
              memberCount: 12,
            }),
          };
        }
        if (url.startsWith('/groups/member/')) {
          return {
            ok: true,
            status: 200,
            json: async () =>
              memberIds.current.map((groupId) => ({ groupId })),
          };
        }
        return { ok: false, status: 404, json: async () => ({}) };
      })
    );
  });

  it('renders a Q-Chat style group invitation card', async () => {
    renderEmbeds('Join us qortal://use-group/action-join/groupid-1143');

    await waitFor(() => {
      expect(screen.getByText('Qortal Friends')).toBeInTheDocument();
    });
    expect(screen.getByText('GROUP INVITATION')).toBeInTheDocument();
    expect(screen.getByText('Come say hello')).toBeInTheDocument();
    expect(screen.getByText('12 members')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Join group' })).toBeInTheDocument();
  });

  it('shows a gold You own it button for the group owner', async () => {
    authState.current = { name: 'Alice', address: 'Qowner' };
    renderEmbeds(
      'Join us qortal://use-group/action-join/groupid-1143',
      resolveTorqTheme('dark', UI_THEME_HUB)
    );

    const button = await screen.findByRole('button', { name: 'You own it' });
    const style = window.getComputedStyle(button);
    expect(style.color).toBe('rgb(62, 34, 0)');
    expect(style.backgroundImage.toLowerCase()).toContain('rgb(255, 152, 0)');
    expect(button).toBeDisabled();
  });

  it('shows a green Joined button after someone else has joined', async () => {
    memberIds.current = [1143];
    renderEmbeds(
      'Join us qortal://use-group/action-join/groupid-1143',
      resolveTorqTheme('dark', UI_THEME_HUB)
    );

    const button = await screen.findByRole('button', { name: 'Joined' });
    const style = window.getComputedStyle(button);
    expect(style.color).toBe('rgb(247, 255, 249)');
    expect(style.backgroundImage.toLowerCase()).toContain('rgb(52, 184, 106)');
    expect(button).toBeDisabled();
  });

  it('renders nothing when the post has no group invite', () => {
    const { container } = renderEmbeds('Just a regular post');
    expect(container).toBeEmptyDOMElement();
  });
});

afterEach(() => {
  authState.current = { name: 'bob', address: 'Qbob' };
  memberIds.current = [];
});
