import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, waitFor } from '@testing-library/react';
import { ThemeProvider, createTheme } from '@mui/material/styles';
import { GroupInviteEmbeds } from '../../components/GroupInviteEmbed';
import { resetGroupMetadataCache } from '../../utils/groupMetadata';
import { createTestStore, jotaiWrapper } from '../../test/jotaiTestHelpers';

vi.mock('qapp-core', () => ({
  useGlobal: () => ({ auth: { name: 'bob', address: 'Qbob' } }),
  showError: vi.fn(),
  showSuccess: vi.fn(),
}));

function renderEmbeds(source: string) {
  const Wrapper = jotaiWrapper(createTestStore());
  return render(
    <Wrapper>
      <ThemeProvider theme={createTheme()}>
        <GroupInviteEmbeds source={source} />
      </ThemeProvider>
    </Wrapper>
  );
}

describe('GroupInviteEmbeds', () => {
  beforeEach(() => {
    resetGroupMetadataCache();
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
            json: async () => [],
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

  it('renders nothing when the post has no group invite', () => {
    const { container } = renderEmbeds('Just a regular post');
    expect(container).toBeEmptyDOMElement();
  });
});
